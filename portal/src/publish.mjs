// Offers a release to the schools, once its images are in the registry:
//
//   BUCKET=... TABLE=... node src/publish.mjs v1.2.0 FOLDER     (the folder is made by deploy/install/bundle.sh)
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { bundleKey, installerKey, openS3 } from './downloads.mjs';
import { openStore } from './store.mjs';
import { isVersion } from './versions.mjs';

const [version, folder] = process.argv.slice(2);
const { BUCKET, TABLE } = process.env;
if (!isVersion(version ?? '') || !folder || !BUCKET || !TABLE) {
  console.error('usage: BUCKET=... TABLE=... node src/publish.mjs v1.2.0 FOLDER');
  process.exit(1);
}

const [bundle, installer] = await Promise.all(['moodle-platform.tar.gz', 'install.sh'].map((name) => readFile(join(folder, name))));
const s3 = openS3();
await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: bundleKey(version), Body: bundle, ContentType: 'application/gzip' }));
await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: installerKey(version), Body: installer, ContentType: 'text/x-shellscript' }));
// Last: from here on, servers see the release.
await openStore({ table: TABLE }).addRelease({ version, sha256: createHash('sha256').update(bundle).digest('hex') });
console.log(`${version} is offered to the schools`);
