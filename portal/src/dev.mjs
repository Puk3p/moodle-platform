// The portal on this computer, for development and for deploy/install/test.sh: the same code, with
// DynamoDB and S3 from containers (AWS_ENDPOINT_URL_DYNAMODB, AWS_ENDPOINT_URL_S3), a registry given
// in REGISTRY as "host user password", and emails written to MAIL_FILE, or printed. See README.md.
import { appendFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { CreateTableCommand, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { createApp } from './app.mjs';
import { openDownloads } from './downloads.mjs';
import { toRequest } from './request.mjs';
import { openStore } from './store.mjs';

const { TABLE = 'portal', BUCKET = 'releases', ADMINS = 'owner@portal.test', PORT = '8098', REGISTRY = 'localhost:5000 school school', MAIL_FILE } = process.env;
const url = process.env.PORTAL_URL ?? `http://localhost:${PORT}`;

await new DynamoDBClient({}).send(new CreateTableCommand({
  TableName: TABLE, BillingMode: 'PAY_PER_REQUEST',
  AttributeDefinitions: [{ AttributeName: 'pk', AttributeType: 'S' }, { AttributeName: 'sk', AttributeType: 'S' }],
  KeySchema: [{ AttributeName: 'pk', KeyType: 'HASH' }, { AttributeName: 'sk', KeyType: 'RANGE' }],
})).catch((e) => {
  if (e.name !== 'ResourceInUseException') throw e;
});

const [registry, user, password] = REGISTRY.split(' ');
const app = createApp({
  store: openStore({ table: TABLE }),
  downloads: { ...openDownloads({ bucket: BUCKET, sts: null }), registryLogin: async () => ({ registry, user, password }) },
  mail: {
    async send({ to, subject, text }) {
      const mail = `To: ${to.join(', ')}\nSubject: ${subject}\n\n${text}\n`;
      await (MAIL_FILE ? appendFile(MAIL_FILE, mail) : console.log(mail));
    },
  },
  config: { url, admins: ADMINS.split(',') },
});

createServer(async (incoming, outgoing) => {
  let body = '';
  for await (const part of incoming) body += part;
  const { pathname, search } = new URL(incoming.url, url);
  // As API Gateway passes a request on.
  const { status, headers, cookies, body: answer } = await app.handle(toRequest({
    requestContext: { http: { method: incoming.method } }, rawPath: pathname, rawQueryString: search.slice(1),
    headers: incoming.headers, cookies: incoming.headers.cookie?.split('; '), body,
  }));
  outgoing.writeHead(status, { ...headers, ...(cookies && { 'set-cookie': cookies }) }).end(answer);
}).listen(Number(PORT), () => console.log(`The portal is at ${url}, for ${ADMINS}`));
