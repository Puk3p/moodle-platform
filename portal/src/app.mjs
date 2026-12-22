// What the portal answers: pages for people, and /api for the servers of the schools.
import { tellOwners } from './health.mjs';
import { CONTENT_POLICY } from './layout.mjs';
import { aYearFrom, hash, hashCode, hintOf, licenseState, newCode, newSecret } from './licenses.mjs';
import * as pages from './pages.mjs';
import { isVersion, newestFirst } from './versions.mjs';

const LINK_MINUTES = 15;
const SESSION_DAYS = 7;
const LINKS_PER_HOUR = 5;
const DOWNLOADS_PER_HOUR = 20;
const KEPT_HISTORY = 20;
const EMAIL = /^[^\s@,<>]+@[^\s@,<>]+\.[^\s@,<>]+$/;
const INSTALLED_VERSION = /^v\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/;

const PAGE_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  // The sign-in link is in the address, so it must not be passed on to other sites. (With
  // no-referrer, browsers would also send the portal's own forms without their origin.)
  'referrer-policy': 'same-origin',
  'content-security-policy': CONTENT_POLICY,
  'strict-transport-security': 'max-age=31536000',
  'x-content-type-options': 'nosniff',
};

const page = (body, status = 200) => ({ status, headers: PAGE_HEADERS, body });
const text = (body, status = 200) => ({
  status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }, body,
});
const go = (location, cookies) => ({ status: 303, headers: { location, 'cache-control': 'no-store' }, cookies, body: '' });

const normalEmail = (value) => String(value ?? '').trim().toLowerCase();

/**
 * config: url, admins (the owners' emails, lower case)
 * request: { method, path, query, headers (lower case names), cookies, body }
 */
export function createApp({ store, downloads, mail, config, now = Date.now }) {
  const secure = config.url.startsWith('https:');
  const COOKIE = secure ? '__Host-portal' : 'portal';
  const cookie = (value, age) => `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? '; Secure' : ''}`;

  async function offered() {
    return (await store.listReleases()).filter((r) => !r.withdrawn).sort((a, b) => newestFirst(a.version, b.version));
  }

  // --- For servers: NAME=value lines, or a sentence to show when it is refused ---

  /** The school whose license the request carries, or the answer that refuses it. */
  async function licensed(request) {
    const code = /^Bearer (.+)$/i.exec(request.headers.authorization ?? '')?.[1];
    const server = request.headers['x-server'] ?? '';
    if (!code || !/^[0-9a-f]{32}$/.test(server)) return { refusal: text('this request carries no license\n', 401) };
    const school = await store.schoolWithCode(hashCode(code));
    if (!school) return { refusal: text('this license code is not known; check it, or ask for a new one\n', 401) };
    if (licenseState(school, now()) === 'blocked') return { refusal: text('this license is suspended\n', 403) };
    if (!(await store.claim(school.id, server))) {
      return { refusal: text('this license is used on another server; ask for it to be released there first\n', 409) };
    }
    return { school, state: licenseState(school, now()) };
  }

  const lines = (values) => text(Object.entries(values).map(([name, value]) => `${name}=${value}\n`).join(''));

  async function report(request) {
    const { school, state, refusal } = await licensed(request);
    if (refusal) return refusal;
    const form = new URLSearchParams(request.body);
    const version = form.get('version') ?? '';
    const failed = form.get('failed') ?? '';
    if (!INSTALLED_VERSION.test(version)) return text('version is missing\n', 400);

    const at = new Date(now()).toISOString();
    const change = {
      report: {
        at, version,
        works: form.get('works') === 'yes',
        autoUpdate: form.get('auto') === 'on',
        failedVersion: INSTALLED_VERSION.test(failed) ? failed : undefined,
        lastUpdate: (form.get('last') ?? '').slice(0, 200) || undefined,
      },
    };
    if (school.report?.version !== version) {
      change.history = [{ at, from: school.report?.version, to: version }, ...(school.history ?? [])].slice(0, KEPT_HISTORY);
    }
    await store.updateSchool(school.id, change);
    const latest = state === 'valid' ? (await offered())[0]?.version : undefined;
    return lines({ state, valid_until: school.validUntil, latest: latest ?? '' });
  }

  async function download(request) {
    const { school, state, refusal } = await licensed(request);
    if (refusal) return refusal;
    if (state !== 'valid') return text(`this license ended on ${school.validUntil}; renew it to download releases\n`, 403);
    if ((await store.countTry(`DOWNLOAD#${school.id}`)) > DOWNLOADS_PER_HOUR) return text('too many downloads; try again in an hour\n', 429);
    const releases = await offered();
    const wanted = new URLSearchParams(request.body).get('version');
    const release = wanted ? releases.find((r) => r.version === wanted) : releases[0];
    if (!release) return text(wanted ? `${wanted} is not offered any more\n` : 'no release was published yet\n', 404);
    const [url, login] = await Promise.all([downloads.bundleUrl(release.version), downloads.registryLogin()]);
    return lines({
      version: release.version, bundle_url: url, bundle_sha256: release.sha256,
      registry: login.registry, registry_user: login.user, registry_password: login.password,
    });
  }

  async function installer() {
    const latest = (await offered())[0];
    return latest ? text(await downloads.installer(latest.version)) : text('echo "No release was published yet." >&2; exit 1\n');
  }

  // --- For people ---

  async function userOf(request) {
    const token = request.cookies[COOKIE];
    const session = token && (await store.getSession(hash(token)));
    return session && { email: session.email, owner: config.admins.includes(session.email) };
  }

  const schoolsOf = async (email) => (await store.listSchools()).filter((s) => s.emails.includes(email));

  async function sendLink(request) {
    const email = normalEmail(new URLSearchParams(request.body).get('email'));
    if (!EMAIL.test(email)) return page(pages.signIn({ error: 'Scrieți o adresă de email validă.' }), 400);
    const known = config.admins.includes(email) || (await schoolsOf(email)).length > 0;
    // The answer is the same for an address that is not known, so that nobody can find out which are.
    if (known && (await store.countTry(`LINK#${hash(email)}`)) <= LINKS_PER_HOUR) {
      const token = newSecret();
      await store.addLogin(hash(token), email, LINK_MINUTES);
      await mail.send({
        to: [email],
        subject: 'Linkul de intrare în portalul școlilor',
        text: `Bună ziua,\n\nIntrați în portal cu acest link, valabil ${LINK_MINUTES} minute:\n\n${config.url}/link?t=${token}\n\nDacă nu l-ați cerut, ignorați acest email.\n`,
      });
    }
    return page(pages.linkSent(email));
  }

  async function useLink(request) {
    const login = await store.takeLogin(hash(new URLSearchParams(request.body).get('t') ?? ''));
    if (!login) return page(pages.message({ title: 'Link expirat', text: 'Linkul a fost folosit deja sau au trecut cele 15 minute. Cereți altul.' }), 400);
    const token = newSecret();
    await store.addSession(hash(token), login.email, SESSION_DAYS);
    return go('/', [cookie(token, SESSION_DAYS * 86_400)]);
  }

  async function signOut(request) {
    const token = request.cookies[COOKIE];
    if (token) await store.endSession(hash(token));
    return go('/', [cookie('', 0)]);
  }

  async function home(user) {
    if (user.owner) return go('/scoli');
    const [schools, releases] = await Promise.all([schoolsOf(user.email), offered()]);
    if (!schools.length) return page(pages.message({ user, title: 'Nicio școală', text: 'Această adresă nu mai este înscrisă la nicio școală.' }));
    return page(pages.mySchools({ user, schools, releases, config, now: now() }));
  }

  /** The school in a form, or what is wrong with it. */
  function readSchool(body) {
    const form = new URLSearchParams(body);
    const values = { name: (form.get('name') ?? '').trim(), emails: form.get('emails') ?? '', validUntil: form.get('validUntil') ?? '', mail: form.get('mail') === 'da' };
    const emails = [...new Set(values.emails.split(/[\s,;]+/).map(normalEmail).filter(Boolean))];
    const errors = [];
    if (!values.name || values.name.length > 120) errors.push('Scrieți numele școlii (cel mult 120 de caractere).');
    if (!emails.length || emails.length > 10 || !emails.every((e) => EMAIL.test(e))) errors.push('Scrieți între 1 și 10 adrese de email valide.');
    if (!/^20\d\d-\d\d-\d\d$/.test(values.validUntil) || Number.isNaN(Date.parse(values.validUntil))) errors.push('Alegeți ziua până la care e valabilă licența.');
    return { values, errors, school: { name: values.name, emails, validUntil: values.validUntil } };
  }

  const issue = () => {
    const code = newCode();
    return { code, codeHash: hashCode(code), codeHint: hintOf(code) };
  };

  async function addSchool(user, request) {
    const { values, errors, school: fields } = readSchool(request.body);
    if (errors.length) return page(pages.newSchool({ user, values, errors }), 400);
    const { code, ...kept } = issue();
    const school = await store.createSchool({ ...fields, ...kept });
    let mailed;
    if (values.mail) {
      mailed = false;
      try {
        await mail.send({
          to: school.emails,
          subject: 'Licența platformei pentru școala dumneavoastră',
          text: `Bună ziua,\n\nCodul de licență pentru ${school.name}:\n\n  ${code}\n\nPentru instalare, rulați pe serverul școlii:\n\n  curl -fsSL ${config.url}/install.sh | sudo bash\n\nVersiunile și licența se văd în portal, unde intrați cu această adresă de email:\n\n  ${config.url}\n\nPăstrați codul: oricine îl are poate folosi licența.\n`,
        });
        mailed = true;
      } catch (e) {
        // The code is shown only now, so it must reach the page whatever happens to the email.
        console.error('license email not sent', e);
      }
    }
    return page(pages.codeShown({ user, school, code, mailed, config }));
  }

  async function schoolAction(user, request, school, action) {
    const back = (done) => go(`/scoli/${school.id}?gata=${done}`);
    switch (action) {
      case undefined: {
        const { values, errors, school: fields } = readSchool(request.body);
        if (errors.length) return page(pages.schoolPage({ user, school, values, errors, now: now() }), 400);
        await store.updateSchool(school.id, fields);
        return back('salvat');
      }
      case 'cod': {
        const { code, ...kept } = issue();
        await store.replaceCode(school, kept);
        return page(pages.codeShown({ user, school, code, config }));
      }
      case 'server':
        // Its last report too: it is about a server the license does not have any more.
        await store.updateSchool(school.id, { server: undefined, report: undefined, told: undefined });
        return back('eliberat');
      case 'suspendare':
        await store.updateSchool(school.id, { blocked: true });
        return back('suspendata');
      case 'reactivare':
        await store.updateSchool(school.id, { blocked: undefined });
        return back('reactivata');
      case 'stergere':
        if (!school.blocked) return go(`/scoli/${school.id}`);
        await store.deleteSchool(school);
        return go('/scoli?gata=stearsa');
      default:
        return undefined;
    }
  }

  async function changeRelease(version, request) {
    const form = new URLSearchParams(request.body);
    const change = {};
    if (form.has('notes')) change.notes = form.get('notes').trim().slice(0, 4000) || undefined;
    if (form.has('withdrawn')) change.withdrawn = form.get('withdrawn') === 'da' || undefined;
    if (Object.keys(change).length) await store.updateRelease(version, change);
    const done = !form.has('withdrawn') ? 'salvat' : change.withdrawn ? 'retrasa' : 'oferita';
    return go(`/versiuni?gata=${done}`);
  }

  async function ownerPage(user, request) {
    const { method, path } = request;
    const done = request.query.get('gata');
    if (path === '/scoli' && method === 'POST') return addSchool(user, request);
    if (path === '/scoli') {
      const [schools, releases] = await Promise.all([store.listSchools(), offered()]);
      return page(pages.schoolList({ user, schools, releases, done, now: now() }));
    }
    if (path === '/scoli/noua') return page(pages.newSchool({ user, values: { validUntil: aYearFrom(now()) } }));
    if (path === '/versiuni') {
      const [schools, releases] = await Promise.all([store.listSchools(), store.listReleases()]);
      return page(pages.releaseList({ user, schools, releases: releases.sort((a, b) => newestFirst(a.version, b.version)), done }));
    }
    const [, version] = /^\/versiuni\/([^/]+)$/.exec(path) ?? [];
    if (version && method === 'POST' && isVersion(version) && (await store.listReleases()).some((r) => r.version === version)) {
      return changeRelease(version, request);
    }
    const [, id, action] = /^\/scoli\/([0-9a-f-]{36})(?:\/([a-z]+))?$/.exec(path) ?? [];
    const school = id && (await store.getSchool(id));
    if (!school) return undefined;
    if (method === 'POST') return schoolAction(user, request, school, action);
    return action ? undefined : page(pages.schoolPage({ user, school, done, now: now() }));
  }

  async function answer(request) {
    const { method, path } = request;
    if (path === '/install.sh' && method === 'GET') return installer();
    if (path === '/api/report' && method === 'POST') return report(request);
    if (path === '/api/download' && method === 'POST') return download(request);
    if (path.startsWith('/api/')) return text('not found\n', 404);
    if (method !== 'GET' && method !== 'POST') return text('not allowed\n', 405);
    // Every form is the portal's own. Together with SameSite, no other site can send one.
    if (method === 'POST' && request.headers.origin !== config.url) return text('sent from another site\n', 403);

    if (path === '/intrare' && method === 'POST') return sendLink(request);
    if (path === '/link') return method === 'POST' ? useLink(request) : page(pages.confirmLink(request.query.get('t') ?? ''));
    if (path === '/iesire' && method === 'POST') return signOut(request);
    const user = await userOf(request);
    if (!user) return path === '/' ? page(pages.signIn()) : go('/');
    if (path === '/') return home(user);
    return (user.owner && (await ownerPage(user, request))) ||
      page(pages.message({ user, title: 'Pagina nu există', text: 'Verificați adresa.' }), 404);
  }

  return {
    async handle(request) {
      try {
        return await answer(request);
      } catch (e) {
        console.error(request.method, request.path, e);
        return request.path.startsWith('/api/') || request.path === '/install.sh'
          ? text('the portal has a problem; try again later\n', 500)
          : page(pages.message({ title: 'Ceva nu a mers', text: 'Încercați din nou peste câteva minute.' }), 500);
      }
    },
    tellOwners: () => tellOwners({ store, mail, config, now }),
  };
}
