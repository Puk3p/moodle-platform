// DynamoDB and S3 for the tests, in containers that go away with them.
import { execFileSync } from 'node:child_process';
import { CreateTableCommand, DynamoDBClient } from '@aws-sdk/client-dynamodb';

const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();

function run(image, port, ...args) {
  const id = docker('run', '-d', '--rm', '-p', `127.0.0.1::${port}`, ...args, image);
  process.on('exit', () => docker('rm', '-f', id));
  return `http://${docker('port', id, String(port)).split('\n')[0]}`;
}

async function until(works) {
  for (let i = 0; ; i++) {
    try {
      return await works();
    } catch (e) {
      if (i > 60) throw e;
      await new Promise((done) => setTimeout(done, 500));
    }
  }
}

export async function start() {
  process.env.AWS_REGION = 'eu-north-1';
  process.env.AWS_ACCESS_KEY_ID = process.env.AWS_SECRET_ACCESS_KEY = 'test';
  process.env.AWS_ENDPOINT_URL_DYNAMODB = run('amazon/dynamodb-local:2.6.1', 8000);
  process.env.AWS_ENDPOINT_URL_S3 = run('adobe/s3mock:5.2.3', 9090, '-e', 'COM_ADOBE_TESTING_S3MOCK_STORE_INITIAL_BUCKETS=releases');
  await until(() => new DynamoDBClient({}).send(new CreateTableCommand({
    TableName: 'portal', BillingMode: 'PAY_PER_REQUEST',
    AttributeDefinitions: [{ AttributeName: 'pk', AttributeType: 'S' }, { AttributeName: 'sk', AttributeType: 'S' }],
    KeySchema: [{ AttributeName: 'pk', KeyType: 'HASH' }, { AttributeName: 'sk', KeyType: 'RANGE' }],
  })));
  await until(async () => {
    if (!(await fetch(`${process.env.AWS_ENDPOINT_URL_S3}/favicon.ico`)).ok) throw new Error('S3 is not up');
  });
}
