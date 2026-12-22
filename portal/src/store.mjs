// Everything the portal remembers, in one DynamoDB table:
//
//   pk              sk         what
//   SCHOOL          <id>       a school: contacts, license, its server's last report
//   CODE#<hash>     CODE       the school a license code belongs to
//   RELEASE         v1.2.0     a version schools can have, written by the release workflow
//   LOGIN#<hash>    LOGIN      a sign-in link that was emailed       (removed by `expires`)
//   SESSION#<hash>  SESSION    someone signed in                     (removed by `expires`)
//   TRIES#<what>    TRIES      how many times, to limit it           (removed by `expires`)
import { randomUUID } from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand, DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, TransactWriteCommand, UpdateCommand,
} from '@aws-sdk/lib-dynamodb';

const isConditionFailure = (e) => e.name === 'ConditionalCheckFailedException';

export function openStore({ table, now = Date.now, client = new DynamoDBClient({}) }) {
  const db = DynamoDBDocumentClient.from(client, { marshallOptions: { removeUndefinedValues: true } });
  const TableName = table;
  const seconds = () => Math.floor(now() / 1000);

  async function get(pk, sk) {
    const { Item } = await db.send(new GetCommand({ TableName, Key: { pk, sk }, ConsistentRead: true }));
    return Item;
  }

  async function all(pk) {
    const items = [];
    let ExclusiveStartKey;
    do {
      const page = await db.send(new QueryCommand({
        TableName, ExclusiveStartKey, ConsistentRead: true,
        KeyConditionExpression: 'pk = :pk', ExpressionAttributeValues: { ':pk': pk },
      }));
      items.push(...page.Items);
      ExclusiveStartKey = page.LastEvaluatedKey;
    } while (ExclusiveStartKey);
    return items;
  }

  /** Sets these attributes of an item that exists, and removes those that are undefined. */
  async function change(pk, sk, values, condition, conditionValues = {}) {
    const names = {};
    const marks = {};
    const set = [];
    const remove = [];
    Object.entries(values).forEach(([name, value], i) => {
      names[`#${i}`] = name;
      if (value === undefined) {
        remove.push(`#${i}`);
      } else {
        marks[`:${i}`] = value;
        set.push(`#${i} = :${i}`);
      }
    });
    const allMarks = { ...marks, ...conditionValues };
    const { Attributes } = await db.send(new UpdateCommand({
      TableName, Key: { pk, sk }, ReturnValues: 'ALL_NEW',
      UpdateExpression: [set.length && `SET ${set.join(', ')}`, remove.length && `REMOVE ${remove.join(', ')}`].filter(Boolean).join(' '),
      ConditionExpression: ['attribute_exists(pk)', condition].filter(Boolean).join(' AND '),
      ExpressionAttributeNames: names,
      ExpressionAttributeValues: Object.keys(allMarks).length ? allMarks : undefined,
    }));
    return Attributes;
  }

  const school = (item) => {
    if (!item) return undefined;
    const { pk, sk, ...rest } = item;
    return { id: sk, ...rest };
  };

  /** Removes and returns an item that can be used once and is not too old. */
  async function take(pk, sk) {
    const { Attributes } = await db.send(new DeleteCommand({ TableName, Key: { pk, sk }, ReturnValues: 'ALL_OLD' }));
    return Attributes && Attributes.expires > seconds() ? Attributes : undefined;
  }

  return {
    async listSchools() {
      return (await all('SCHOOL')).map(school).sort((a, b) => a.name.localeCompare(b.name, 'ro'));
    },
    getSchool: async (id) => school(await get('SCHOOL', id)),

    async createSchool({ name, emails, validUntil, codeHash, codeHint }) {
      const id = randomUUID();
      const item = { pk: 'SCHOOL', sk: id, name, emails, validUntil, codeHash, codeHint, createdAt: new Date(now()).toISOString() };
      await db.send(new TransactWriteCommand({
        TransactItems: [
          { Put: { TableName, Item: item, ConditionExpression: 'attribute_not_exists(pk)' } },
          { Put: { TableName, Item: { pk: `CODE#${codeHash}`, sk: 'CODE', school: id }, ConditionExpression: 'attribute_not_exists(pk)' } },
        ],
      }));
      return school(item);
    },

    updateSchool: async (id, values) => school(await change('SCHOOL', id, values)),

    /** A new code instead of the one the school has, which stops working at once. */
    async replaceCode({ id, codeHash: old }, { codeHash, codeHint }) {
      await db.send(new TransactWriteCommand({
        TransactItems: [
          { Delete: { TableName, Key: { pk: `CODE#${old}`, sk: 'CODE' } } },
          { Put: { TableName, Item: { pk: `CODE#${codeHash}`, sk: 'CODE', school: id }, ConditionExpression: 'attribute_not_exists(pk)' } },
          {
            Update: {
              TableName, Key: { pk: 'SCHOOL', sk: id },
              UpdateExpression: 'SET codeHash = :new, codeHint = :hint',
              ConditionExpression: 'codeHash = :old',
              ExpressionAttributeValues: { ':new': codeHash, ':hint': codeHint, ':old': old },
            },
          },
        ],
      }));
    },

    async deleteSchool({ id, codeHash }) {
      await db.send(new TransactWriteCommand({
        TransactItems: [
          { Delete: { TableName, Key: { pk: `CODE#${codeHash}`, sk: 'CODE' } } },
          { Delete: { TableName, Key: { pk: 'SCHOOL', sk: id } } },
        ],
      }));
    },

    async schoolWithCode(codeHash) {
      const found = await get(`CODE#${codeHash}`, 'CODE');
      return found && school(await get('SCHOOL', found.school));
    },

    /** Makes this the server of the license, unless it has another. Returns whether it is. */
    async claim(id, server) {
      try {
        await change('SCHOOL', id, { server }, '(attribute_not_exists(server) OR server = :server)', { ':server': server });
        return true;
      } catch (e) {
        if (isConditionFailure(e)) return false;
        throw e;
      }
    },

    async listReleases() {
      return (await all('RELEASE')).map(({ pk, sk, ...rest }) => ({ version: sk, ...rest }));
    },
    /** For the release workflow. A version that schools may already have is never replaced. */
    addRelease: ({ version, sha256 }) => db.send(new PutCommand({
      TableName,
      Item: { pk: 'RELEASE', sk: version, sha256, publishedAt: new Date(now()).toISOString() },
      ConditionExpression: 'attribute_not_exists(pk)',
    })),
    updateRelease: (version, values) => change('RELEASE', version, values),

    addLogin: (tokenHash, email, minutes) => db.send(new PutCommand({
      TableName, Item: { pk: `LOGIN#${tokenHash}`, sk: 'LOGIN', email, expires: seconds() + minutes * 60 },
    })),
    takeLogin: (tokenHash) => take(`LOGIN#${tokenHash}`, 'LOGIN'),

    addSession: (tokenHash, email, days) => db.send(new PutCommand({
      TableName, Item: { pk: `SESSION#${tokenHash}`, sk: 'SESSION', email, expires: seconds() + days * 86_400 },
    })),
    async getSession(tokenHash) {
      const session = await get(`SESSION#${tokenHash}`, 'SESSION');
      return session && session.expires > seconds() ? session : undefined;
    },
    endSession: (tokenHash) => take(`SESSION#${tokenHash}`, 'SESSION'),

    /** Counts one more try of this in the current hour, and returns how many there were. */
    async countTry(what) {
      const { Attributes } = await db.send(new UpdateCommand({
        TableName, Key: { pk: `TRIES#${what}#${Math.floor(now() / 3_600_000)}`, sk: 'TRIES' }, ReturnValues: 'ALL_NEW',
        UpdateExpression: 'ADD tries :one SET expires = :expires',
        ExpressionAttributeValues: { ':one': 1, ':expires': seconds() + 7200 },
      }));
      return Attributes.tries;
    },
  };
}
