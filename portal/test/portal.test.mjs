// The portal as people and servers use it, with a real DynamoDB and S3 behind it.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { before, beforeEach, test } from 'node:test';
import { promisify } from 'node:util';
import { createApp } from '../src/app.mjs';
import { openDownloads } from '../src/downloads.mjs';
import { toRequest } from '../src/request.mjs';
import { openStore } from '../src/store.mjs';
import { start } from './services.mjs';

const URL_ = 'https://portal.test';
const OWNER = 'owner@portal.test';
const SERVER = 'a'.repeat(32);
const OTHER_SERVER = 'b'.repeat(32);
const HOUR = 3600 * 1000;

let clock = Date.parse('2027-01-15T10:00:00Z');
let store;
let app;
let sent;
let mailFails = false;

before(async () => {
  await start();
  const now = () => clock;
  store = openStore({ table: 'portal', now });
  app = createApp({
    store, now,
    downloads: { ...openDownloads({ bucket: 'releases', sts: null }), registryLogin: async () => ({ registry: 'registry.test', user: 'AWS', password: 'pull-only' }) },
    mail: {
      async send(mail) {
        if (mailFails) throw new Error('no mail today');
        sent.push(mail);
      },
    },
    config: { url: URL_, admins: [OWNER] },
  });
  for (const version of ['v1.9.0', 'v1.10.0']) await publish(version);
});

beforeEach(() => {
  sent = [];
  mailFails = false;
  clock += 3 * HOUR; // the limits are per hour
});

async function publish(version) {
  const folder = await mkdtemp(join(tmpdir(), 'release-'));
  await writeFile(join(folder, 'moodle-platform.tar.gz'), `files of ${version}`);
  await writeFile(join(folder, 'install.sh'), `echo ${version}\n`);
  return promisify(execFile)('node', ['src/publish.mjs', version, folder], { env: { ...process.env, TABLE: 'portal', BUCKET: 'releases' } });
}

function browser() {
  let cookies = [];
  const send = async (method, path, form, headers = {}) => {
    const [rawPath, rawQueryString = ''] = path.split('?');
    const answer = await app.handle(toRequest({
      requestContext: { http: { method } }, rawPath, rawQueryString, cookies,
      headers: { ...(method === 'POST' && { origin: URL_ }), ...headers },
      body: form && Buffer.from(new URLSearchParams(form).toString()).toString('base64'), isBase64Encoded: true,
    }));
    if (answer.cookies) cookies = answer.cookies.map((c) => c.split(';')[0]);
    return answer;
  };
  return { get: (path) => send('GET', path), post: (path, form = {}, headers) => send('POST', path, form, headers) };
}

const linkIn = (mail) => /\/link\?t=([\w-]+)/.exec(mail.text)[1];

async function signedIn(email) {
  const b = browser();
  await b.post('/intrare', { email });
  assert.equal((await b.post('/link', { t: linkIn(sent.pop()) })).status, 303);
  return b;
}

let count = 0;
async function newSchool(owner, form = {}) {
  const name = `Școala ${++count}`;
  const email = `it${count}@school.test`;
  const answer = await owner.post('/scoli', { name, emails: email, validUntil: '2027-12-31', ...form });
  assert.equal(answer.status, 200, answer.body);
  const code = /MDL(-[2-9A-Z]{5}){5}/.exec(answer.body)[0];
  const id = /\/scoli\/([0-9a-f-]{36})/.exec(answer.body)[1];
  return { id, name, email, code, page: `/scoli/${id}` };
}

async function server(path, code, form = {}, id = SERVER) {
  const { status, body } = await browser().post(path, form, { origin: undefined, authorization: `Bearer ${code}`, 'x-server': id });
  return { status, body, ...Object.fromEntries(body.split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])) };
}
const report = (code, form, id) => server('/api/report', code, { version: 'v1.9.0', works: 'yes', auto: 'on', ...form }, id);
const download = (code, form, id) => server('/api/download', code, form, id);

test('a link signs in once, and only until it expires', async () => {
  const b = browser();
  await b.post('/intrare', { email: ' Owner@Portal.test ' });
  assert.deepEqual(sent[0].to, [OWNER]);
  const t = linkIn(sent[0]);
  assert.match((await b.get(`/link?t=${t}`)).body, new RegExp(`value="${t}"`), 'opening it does not use it up');
  const signed = await b.post('/link', { t });
  assert.match(signed.cookies[0], /^__Host-portal=[\w-]{43}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=604800; Secure$/);
  assert.equal((await b.get('/scoli')).status, 200);
  assert.equal((await browser().post('/link', { t })).status, 400, 'a second time');

  await b.post('/intrare', { email: OWNER });
  clock += 16 * 60 * 1000;
  assert.equal((await browser().post('/link', { t: linkIn(sent[1]) })).status, 400, 'after 15 minutes');

  await b.post('/iesire');
  assert.equal((await b.get('/scoli')).headers.location, '/');
});

test('a session ends after a week', async () => {
  const owner = await signedIn(OWNER);
  clock += 8 * 24 * HOUR;
  assert.equal((await owner.get('/scoli')).headers.location, '/');
});

test('an unknown address gets the same answer and no email', async () => {
  const known = await browser().post('/intrare', { email: OWNER });
  const unknown = await browser().post('/intrare', { email: 'nobody@portal.test' });
  assert.equal(unknown.body, known.body.replaceAll(OWNER, 'nobody@portal.test'));
  assert.equal(sent.length, 1);
});

test('nobody can be flooded with links', async () => {
  for (let i = 0; i < 8; i++) await browser().post('/intrare', { email: OWNER });
  assert.equal(sent.length, 5);
});

test('forms of other sites are refused', async () => {
  const owner = await signedIn(OWNER);
  for (const origin of ['https://evil.test', 'null', undefined]) {
    assert.equal((await owner.post('/scoli', { name: 'x' }, { origin })).status, 403);
  }
});

test('a school sees itself, and nothing of the owner or of other schools', async () => {
  const owner = await signedIn(OWNER);
  const mine = await newSchool(owner);
  const other = await newSchool(owner);
  await report(mine.code);
  const school = await signedIn(mine.email);
  const { body } = await school.get('/');
  assert.match(body, new RegExp(mine.name));
  assert.match(body, /A apărut versiunea 1\.10\.0\. Se instalează singură la noapte/);
  assert.doesNotMatch(body, new RegExp(other.name));
  for (const path of ['/scoli', '/scoli/noua', '/versiuni', mine.page, other.page]) assert.equal((await school.get(path)).status, 404, path);
  for (const path of ['/scoli', mine.page, `${mine.page}/cod`, `${other.page}/suspendare`, '/versiuni/v1.9.0']) {
    assert.equal((await school.post(path, { name: 'x', emails: mine.email, validUntil: '2099-01-01' })).status, 404, path);
  }
  assert.equal((await report(mine.code)).valid_until, '2027-12-31');
  assert.equal((await browser().get(mine.page)).headers.location, '/', 'nor someone who is not signed in');
});

test('the owner types a school in, and what is typed is not trusted', async () => {
  const owner = await signedIn(OWNER);
  const bad = await owner.post('/scoli', { name: '"><script>alert(1)</script>', emails: 'nope', validUntil: 'soon' });
  assert.equal(bad.status, 400);
  assert.doesNotMatch(bad.body, /<script/);
  const school = await newSchool(owner, { name: '<b>Liceul</b>', emails: 'A@school.test, b@school.test a@school.test', mail: 'da' });
  assert.deepEqual(sent.pop().to, ['a@school.test', 'b@school.test']);
  assert.match((await owner.get('/scoli')).body, /&lt;b&gt;Liceul/);
  assert.doesNotMatch((await owner.get(school.page)).body, new RegExp(school.code), 'the code is shown once');
  assert.ok(!JSON.stringify(await store.getSchool(school.id)).includes(school.code), 'and not kept');
});

test('the code is shown even when it cannot be emailed', async () => {
  const owner = await signedIn(OWNER);
  mailFails = true;
  const { body } = await owner.post('/scoli', { name: 'Fără email', emails: 'it@far.test', validUntil: '2027-12-31', mail: 'da' });
  assert.match(body, /MDL(-[2-9A-Z]{5}){5}/);
  assert.match(body, /Emailul nu a putut fi trimis/, 'and the owner knows that the school got nothing');
  mailFails = false;
  assert.doesNotMatch((await owner.post('/scoli', { name: 'Nici cerut', emails: 'it@far.test', validUntil: '2027-12-31' })).body, /nu a putut fi trimis/);
});

test('a page says what was just done, and nothing that somebody wrote in its address', async () => {
  const owner = await signedIn(OWNER);
  const school = await newSchool(owner);
  const { location } = (await owner.post(school.page, { name: school.name, emails: school.email, validUntil: '2028-12-31' })).headers;
  assert.match((await owner.get(location)).body, /Modificările au fost salvate/);
  for (const word of ['constructor', '<b>x</b>']) {
    const { status, body } = await owner.get(`${school.page}?gata=${encodeURIComponent(word)}`);
    assert.equal(status, 200);
    assert.doesNotMatch(body, /role="status"/);
  }
});

test('a page runs the portal\'s own script and no other', async () => {
  const owner = await signedIn(OWNER);
  const { headers, body } = await owner.post('/scoli', { name: 'Cu buton', emails: 'it@buton.test', validUntil: '2027-12-31' });
  const allowed = /script-src '(sha256-[^']+)'/.exec(headers['content-security-policy'])[1];
  const scripts = [...body.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, script]) => `sha256-${createHash('sha256').update(script).digest('base64')}`);
  assert.deepEqual(scripts, [allowed]);
  assert.doesNotMatch(headers['content-security-policy'], /unsafe/);
});

test('a server with a license gets the newest release, and working links', async () => {
  const { code } = await newSchool(await signedIn(OWNER));
  assert.equal((await report(code)).latest, 'v1.10.0', 'by number, not by letter');
  const release = await download(` ${code.toLowerCase()} `.trim());
  assert.equal(release.version, 'v1.10.0');
  const file = Buffer.from(await (await fetch(release.bundle_url)).arrayBuffer());
  assert.equal(file.toString(), 'files of v1.10.0');
  assert.equal(createHash('sha256').update(file).digest('hex'), release.bundle_sha256);
  assert.match(release.bundle_url, /X-Amz-Expires=900/);
  assert.deepEqual([release.registry, release.registry_user, release.registry_password], ['registry.test', 'AWS', 'pull-only']);
  assert.equal((await download(code, { version: 'v1.9.0' })).version, 'v1.9.0');
  assert.equal((await download(code, { version: 'v7.0.0' })).status, 404);
  assert.equal((await browser().get('/install.sh')).body, 'echo v1.10.0\n', 'the installer needs no license');
});

test('without a license there is nothing to download', async () => {
  assert.equal((await download('MDL-AAAAA-AAAAA-AAAAA-AAAAA-AAAAA')).status, 401);
  assert.equal((await browser().post('/api/download', {}, { 'x-server': SERVER })).status, 401);
  const { code } = await newSchool(await signedIn(OWNER));
  assert.equal((await download(code, {}, 'not an id')).status, 401);
});

test('downloads are limited', async () => {
  const { code } = await newSchool(await signedIn(OWNER));
  for (let i = 0; i < 20; i++) assert.equal((await download(code)).status, 200);
  assert.equal((await download(code)).status, 429);
});

test('a license works on one server, until it is released', async () => {
  const owner = await signedIn(OWNER);
  const school = await newSchool(owner);
  assert.equal((await download(school.code)).status, 200);
  assert.equal((await download(school.code, {}, OTHER_SERVER)).status, 409);
  assert.equal((await report(school.code, {}, OTHER_SERVER)).status, 409);
  await owner.post(`${school.page}/server`);
  assert.equal((await download(school.code, {}, OTHER_SERVER)).status, 200);
  assert.equal((await download(school.code)).status, 409);
});

test('an expired license still reports, but gets no releases', async () => {
  const owner = await signedIn(OWNER);
  const school = await newSchool(owner, { validUntil: '2027-01-01' });
  const answer = await report(school.code);
  assert.deepEqual([answer.state, answer.latest], ['expired', '']);
  assert.equal((await download(school.code)).status, 403);
  await owner.post(school.page, { name: school.name, emails: school.email, validUntil: '2028-01-01' });
  assert.equal((await download(school.code)).status, 200, 'renewed');
});

test('a suspended license gets nothing, and only then can the school be deleted', async () => {
  const owner = await signedIn(OWNER);
  const school = await newSchool(owner);
  await owner.post(`${school.page}/stergere`);
  assert.equal((await owner.get(school.page)).status, 200, 'not deleted while it is in use');
  await owner.post(`${school.page}/suspendare`);
  assert.equal((await report(school.code)).status, 403);
  await owner.post(`${school.page}/reactivare`);
  assert.equal((await report(school.code)).status, 200);
  await owner.post(`${school.page}/suspendare`);
  await owner.post(`${school.page}/stergere`);
  assert.equal((await owner.get(school.page)).status, 404);
  assert.equal((await report(school.code)).status, 401);
});

test('a new code replaces the old one', async () => {
  const owner = await signedIn(OWNER);
  const school = await newSchool(owner);
  const { body } = await owner.post(`${school.page}/cod`);
  const code = /MDL(-[2-9A-Z]{5}){5}/.exec(body)[0];
  assert.equal((await report(school.code)).status, 401);
  assert.equal((await report(code)).status, 200);
});

test('a version can be described, and withdrawn', async () => {
  const owner = await signedIn(OWNER);
  await publish('v1.11.0');
  await owner.post('/versiuni/v1.11.0', { notes: 'Teme cu termen limită' });
  const school = await newSchool(owner);
  assert.equal((await report(school.code)).latest, 'v1.11.0');
  assert.match((await (await signedIn(school.email)).get('/')).body, /Teme cu termen limită/);
  await owner.post('/versiuni/v1.11.0', { withdrawn: 'da' });
  assert.equal((await report(school.code)).latest, 'v1.10.0');
  assert.match((await owner.get('/versiuni')).body, /Teme cu termen limită/, 'withdrawing keeps what was written');
  assert.equal((await download(school.code, { version: 'v1.11.0' })).status, 404);
  await assert.rejects(publish('v1.11.0'), 'a published version is not replaced');
  assert.equal((await owner.post('/versiuni/v9.9.9', { notes: 'x' })).status, 404);
});

test('the history keeps what was installed', async () => {
  const owner = await signedIn(OWNER);
  const school = await newSchool(owner);
  await report(school.code);
  await report(school.code);
  await report(school.code, { version: 'v1.10.0', last: 'v1.9.0 -> v1.10.0' });
  const { history, report: last } = await store.getSchool(school.id);
  assert.deepEqual(history.map((h) => [h.from, h.to]), [['v1.9.0', 'v1.10.0'], [undefined, 'v1.9.0']]);
  assert.equal(last.lastUpdate, 'v1.9.0 -> v1.10.0');
  assert.match((await owner.get(school.page)).body, /De la 1\.9\.0 la 1\.10\.0/);
});

test('the owner is told about a problem once, and again if it comes back', async () => {
  const owner = await signedIn(OWNER);
  await app.tellOwners();
  sent = [];
  const failing = await newSchool(owner);
  const silent = await newSchool(owner);
  const byHand = await newSchool(owner);
  await report(failing.code, { failed: 'v1.10.0' });
  await report(silent.code);
  await report(byHand.code, { auto: 'off' });
  await app.tellOwners();
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].to, [OWNER]);
  assert.match(sent[0].text, /Actualizarea la 1\.10\.0 nu a mers; a rămas pe 1\.9\.0/);
  assert.doesNotMatch(sent[0].text, new RegExp(`${silent.name}\\n`));

  await app.tellOwners();
  assert.equal(sent.length, 1, 'once');

  clock += 51 * HOUR;
  await report(failing.code, { version: 'v1.10.0' });
  await app.tellOwners();
  assert.equal(sent.length, 2);
  assert.match(sent[1].text, new RegExp(`${silent.name}\\n  - Serverul nu a mai dat niciun semn`));
  assert.doesNotMatch(sent[1].text, new RegExp(`${byHand.name}\\n`), 'one that updates by hand is not expected to report');

  await report(failing.code, { version: 'v1.10.0', works: 'no' });
  mailFails = true;
  await assert.rejects(app.tellOwners());
  mailFails = false;
  await app.tellOwners();
  assert.match(sent[2].text, /Platforma nu răspunde/, 'told the next time, if the email failed');
});

test('the owner is told before a license ends', async () => {
  const owner = await signedIn(OWNER);
  await app.tellOwners();
  sent = [];
  const day = (days) => new Date(clock + days * 24 * HOUR).toISOString().slice(0, 10);
  const soon = await newSchool(owner, { validUntil: day(20) });
  const later = await newSchool(owner, { validUntil: day(40) });
  await app.tellOwners();
  assert.match(sent[0].text, new RegExp(`${soon.name}\\n  - Licența expiră pe`));
  assert.doesNotMatch(sent[0].text, new RegExp(`${later.name}\\n`));
});
