#!/usr/bin/env bash
# Puts the portal on AWS, or updates it there. Needs the AWS CLI, signed in to the account.
#
#   portal/deploy.sh Domain=portal.example.org CertificateArn=arn:... MailDomain=example.org \
#     Admins=me@example.org AlarmEmail=me@example.org       the first time (see README.md)
#   portal/deploy.sh                                        after that, to update the code
set -euo pipefail

cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-north-1}
stack=moodle-portal
account=$(aws sts get-caller-identity --query Account --output text)
bucket=$stack-code-$account

npm ci --no-audit --no-fund
npm run build
(cd dist && zip -qX portal.zip index.mjs)
key=portal-$(git hash-object dist/index.mjs).zip

if ! aws s3api head-bucket --bucket "$bucket" 2>/dev/null; then
  aws s3api create-bucket --bucket "$bucket" --create-bucket-configuration "LocationConstraint=$AWS_REGION" >/dev/null
fi
aws s3 cp --only-show-errors dist/portal.zip "s3://$bucket/$key"
aws cloudformation deploy --stack-name "$stack" --template-file template.yaml \
  --capabilities CAPABILITY_IAM CAPABILITY_AUTO_EXPAND --no-fail-on-empty-changeset \
  --parameter-overrides "CodeBucket=$bucket" "CodeKey=$key" "$@"
aws cloudformation describe-stacks --stack-name "$stack" --query 'Stacks[0].Outputs[].[OutputKey,OutputValue]' --output table
