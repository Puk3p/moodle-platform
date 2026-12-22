// The private files of a release: what a server with a valid license is given to download it.
import { ECRClient, GetAuthorizationTokenCommand } from '@aws-sdk/client-ecr';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { AssumeRoleCommand, STSClient } from '@aws-sdk/client-sts';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const LINK_SECONDS = 900;

export const bundleKey = (version) => `releases/${version}/moodle-platform.tar.gz`;
export const installerKey = (version) => `releases/${version}/install.sh`;

/** For any S3-compatible server, when AWS_ENDPOINT_URL_S3 says so (development and tests). */
export const openS3 = () => new S3Client({ forcePathStyle: Boolean(process.env.AWS_ENDPOINT_URL_S3) });

export function openDownloads({ bucket, pullRole, s3 = openS3(), sts = new STSClient({}) }) {
  return {
    /** A link to the release's files that works for a few minutes. */
    bundleUrl: (version) =>
      getSignedUrl(s3, new GetObjectCommand({ Bucket: bucket, Key: bundleKey(version) }), { expiresIn: LINK_SECONDS }),

    async installer(version) {
      const { Body } = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: installerKey(version) }));
      return Body.transformToString();
    },

    /**
     * What `docker login` needs to pull the images. A registry password can do whatever the role that
     * asked for it can, so it is asked for as a role that can only pull these images.
     */
    async registryLogin() {
      const { Credentials } = await sts.send(new AssumeRoleCommand({ RoleArn: pullRole, RoleSessionName: 'school', DurationSeconds: 3600 }));
      const ecr = new ECRClient({
        credentials: { accessKeyId: Credentials.AccessKeyId, secretAccessKey: Credentials.SecretAccessKey, sessionToken: Credentials.SessionToken },
      });
      const { authorizationData: [login] } = await ecr.send(new GetAuthorizationTokenCommand({}));
      const [user, password] = Buffer.from(login.authorizationToken, 'base64').toString().split(':');
      return { registry: new URL(login.proxyEndpoint).host, user, password };
    },
  };
}
