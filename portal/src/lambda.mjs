// The portal on AWS Lambda: behind an API Gateway HTTP API, and once a day from EventBridge Scheduler.
import { createApp } from './app.mjs';
import { openDownloads } from './downloads.mjs';
import { openMail } from './mail.mjs';
import { toRequest } from './request.mjs';
import { openStore } from './store.mjs';

const { TABLE, BUCKET, PULL_ROLE, PORTAL_URL, ADMINS, MAIL_FROM } = process.env;

const app = createApp({
  store: openStore({ table: TABLE }),
  downloads: openDownloads({ bucket: BUCKET, pullRole: PULL_ROLE }),
  mail: openMail({ from: MAIL_FROM }),
  config: { url: PORTAL_URL, admins: ADMINS.toLowerCase().split(/[\s,]+/).filter(Boolean) },
});

export async function handler(event) {
  // Fails loudly, for the alarm on the function's errors.
  if (event.job === 'tell-owners') return app.tellOwners();
  const { status, headers, cookies, body } = await app.handle(toRequest(event));
  return { statusCode: status, headers, cookies, body };
}
