# The schools' portal

Where the owner of the platform gives licenses to schools, and where a school sees its version, what
is new and until when its license is valid. It also gives releases to the schools' servers, in
exchange for the license code. Its pages are in Romanian.

| Who | How | What they can do |
|---|---|---|
| The owner (`Admins`) | a sign-in link by email | add, renew, suspend schools; describe and withdraw versions |
| A school (the emails the owner typed in) | a sign-in link by email | see its own version, history and license |
| A school's server | its license code | report its state every night; download releases |

A license is for one server. When it ends or is suspended, the school's platform **keeps working**; it
only stops getting releases. Every morning at 8 the owner gets one email about what went wrong since
the last one: a failed update, a platform that does not answer, a server silent for two days, a
license that ends within 30 days.

The portal keeps the schools' names and contact emails, and what each server reports: version, whether
it works, the last update. Nothing about teachers or students. Of license codes, sign-in links and
sessions it keeps only the hashes.

## How it is made

One Lambda function (`src/lambda.mjs`) behind an API Gateway HTTP API, one DynamoDB table, a private S3
bucket with the releases' files and private ECR repositories with their images. All of it is in
[template.yaml](template.yaml); nothing runs, or costs, while nobody uses it, except storage.

`POST /api/download` answers with links and a registry password that stop working by themselves: 15
minutes for the files, 12 hours for the registry, which can only pull the platform's images.

## On this computer

Needs Docker and Node.js 24.

```bash
npm ci && npm test
```

To look at it, start DynamoDB and S3 in containers and then the portal. Emails are printed.

```bash
docker run -d --rm -p 127.0.0.1:18000:8000 amazon/dynamodb-local:2.6.1
```

```bash
docker run -d --rm -p 127.0.0.1:19090:9090 -e COM_ADOBE_TESTING_S3MOCK_STORE_INITIAL_BUCKETS=releases adobe/s3mock:5.2.3
```

```bash
AWS_REGION=eu-north-1 AWS_ACCESS_KEY_ID=test AWS_SECRET_ACCESS_KEY=test AWS_ENDPOINT_URL_DYNAMODB=http://127.0.0.1:18000 AWS_ENDPOINT_URL_S3=http://127.0.0.1:19090 npm run dev
```

Then open http://localhost:8098 and sign in as `owner@portal.test`.

## On AWS, the first time

The address must be the final one: every school's server keeps it.

1. In **ACM** (`eu-north-1`), request a public certificate for the portal's address, and add the CNAME
   record it asks for to the domain. Wait until it is issued.
2. ```bash
   portal/deploy.sh Domain=portal.example.org CertificateArn=arn:aws:acm:... MailDomain=example.org Admins=me@example.org AlarmEmail=me@example.org
   ```
   If the account already has GitHub's OIDC provider, add `GitHubProvider=<its ARN>`.
3. Add to the domain the records it prints at the end: one CNAME for the portal and three for emails.
4. In **SES** (`eu-north-1`), request production access. Until AWS grants it, emails reach only
   addresses verified there.
5. In GitHub → Settings → Secrets and variables → Actions → **Variables**: `PORTAL_URL`
   (`https://portal.example.org`), `RELEASE_ROLE`, `RELEASE_BUCKET`, `RELEASE_TABLE`, as printed.
6. Confirm the subscription email from AWS, for alarms about the portal itself.

After a change to the portal: `portal/deploy.sh`, without anything else.

## Closing the code

A license only means something if releases cannot be had without it. **In this order, before the first
release to schools:**

1. Make the repository private (GitHub → Settings → Danger Zone). From then on, `deploy.yml` puts our
   own server's images in new packages, `moodle-site/*`, which are private from the start. Packages that
   were public cannot be made private again.
2. Push to `main`, and check that our server runs the images from `moodle-site`.
3. Delete the old public packages (`moodle/*`).

What was public under the MIT license stays free for whoever has a copy.
