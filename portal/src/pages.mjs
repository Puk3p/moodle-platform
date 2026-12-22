// The portal's pages. In Romanian, for the schools and the owner; without any script.
import { createHash } from 'node:crypto';
import { dateTime, day } from './format.mjs';
import { problemsOf } from './health.mjs';
import { html } from './html.mjs';
import { daysLeft, licenseState } from './licenses.mjs';
import { isNewer } from './versions.mjs';

const STYLE = `
*{box-sizing:border-box}
body{margin:0;background:#f8f6f5;color:#0f172a;font:16px/1.5 Roboto,"Helvetica Neue",Arial,sans-serif}
a{color:#c2410b}
header{background:#fff;border-bottom:1px solid #e2e8f0}
header>div,main{max-width:1000px;margin:0 auto;padding:16px 24px}
header>div{display:flex;flex-wrap:wrap;align-items:center;gap:8px 24px}
header strong{margin-right:auto;font-size:1.125rem}
main{padding-top:32px;padding-bottom:64px}
h1{font-size:1.75rem;line-height:1.2;margin:0 0 24px}
h2{font-size:1.125rem;margin:0 0 12px}
section,.card{background:#fff;border:1px solid #f0ebe9;border-radius:16px;padding:24px;margin:0 0 24px}
.narrow{max-width:440px;margin:48px auto}
.top{display:flex;flex-wrap:wrap;gap:16px;align-items:center;justify-content:space-between;margin-bottom:24px}
.top h1{margin:0}
.muted{color:#64748b}
.scroll{overflow-x:auto}
table{width:100%;border-collapse:collapse}
th,td{text-align:left;padding:12px 16px 12px 0;border-bottom:1px solid #f0ebe9;vertical-align:top}
th{font-size:.875rem;color:#64748b;font-weight:600}
tr:last-child td{border-bottom:0}
dl{display:grid;grid-template-columns:max-content 1fr;gap:8px 24px;margin:0}
dt{color:#64748b}
dd{margin:0;overflow-wrap:anywhere}
label{display:block;font-weight:600;margin:0 0 16px}
label small{display:block;font-weight:400;color:#64748b}
input,textarea{display:block;width:100%;margin-top:6px;padding:10px 12px;border:1px solid #94a3b8;border-radius:10px;font:inherit;font-weight:400;background:#fff;color:inherit}
input[type=checkbox]{display:inline;width:auto;margin:0 8px 0 0}
input:focus,textarea:focus,button:focus-visible,a:focus-visible{outline:3px solid #fdba74;outline-offset:1px}
button,.button{display:inline-block;border:1px solid #c2410b;background:#c2410b;color:#fff;border-radius:10px;padding:10px 18px;font:inherit;font-weight:600;text-decoration:none;cursor:pointer}
button:hover,.button:hover{background:#9a3412}
button.quiet{background:#fff;color:#334155;border-color:#94a3b8}
button.quiet:hover{background:#f8f6f5}
button.link{background:none;border:0;padding:0;color:#c2410b;font-weight:400;text-decoration:underline}
.actions{display:flex;flex-wrap:wrap;gap:12px}
.tag{display:inline-block;border-radius:99px;padding:2px 10px;font-size:.875rem;font-weight:600;white-space:nowrap;background:#f3f4f6;color:#334155}
.good{background:#d1fae5;color:#065f46}
.bad{background:#fee2e2;color:#991b1b}
.warn{background:#ffedd5;color:#9a3412}
.notice{border-radius:12px;padding:12px 16px;margin:0 0 24px}
.notice ul{margin:0;padding-left:20px}
pre{background:#0f172a;color:#f8fafc;border-radius:12px;padding:16px;overflow-x:auto;font-size:.875rem;margin:12px 0}
.code{font:600 1.25rem/1.4 ui-monospace,Menlo,Consolas,monospace;overflow-wrap:anywhere}
.notes{white-space:pre-line}
.problem{color:#9a3412}
details summary{cursor:pointer;font-weight:600}
@media(max-width:600px){dl{grid-template-columns:1fr;gap:0}dd{margin-bottom:12px}header>div,main{padding-left:16px;padding-right:16px}}
`;

export const STYLE_HASH = createHash('sha256').update(STYLE).digest('base64');

// The style is put in as it is: its hash is what the browser compares.
const layout = (title, content, user) =>
  `<!doctype html><html lang="ro"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${html`${title}`} · Portalul școlilor</title><style>${STYLE}</style></head><body>${html`
<header><div><strong>Portalul școlilor</strong>
${user?.owner && html`<a href="/scoli">Școli</a><a href="/versiuni">Versiuni</a>`}
${user && html`<span class="muted">${user.email}</span><form method="post" action="/iesire"><button class="link">Ieșire</button></form>`}
</div></header><main>${content}</main>`}</body></html>`;

const notice = (kind, items) =>
  items.length > 0 && html`<div class="notice ${kind}"><ul>${items.map((text) => html`<li>${text}</li>`)}</ul></div>`;

const command = (config) => html`<pre>curl -fsSL ${config.url}/install.sh | sudo bash</pre>`;

function licenseTag(school, now) {
  const state = licenseState(school, now);
  if (state === 'blocked') return html`<span class="tag bad">suspendată</span>`;
  if (state === 'expired') return html`<span class="tag bad">expirată pe ${day(school.validUntil)}</span>`;
  const left = daysLeft(school, now);
  return html`<span class="tag ${left <= 30 ? 'warn' : 'good'}">până pe ${day(school.validUntil)}</span>`;
}

// --- Signing in --------------------------------------------------------------------------------

export const signIn = ({ error } = {}) => layout('Intrare', html`<div class="card narrow">
<h1>Intrare</h1>
${error && notice('bad', [error])}
<form method="post" action="/intrare">
<label>Emailul școlii<input type="email" name="email" autocomplete="email" required autofocus></label>
<button>Trimite-mi linkul de intrare</button>
</form>
<p class="muted">Nu aveți nevoie de parolă: primiți pe email un link cu care intrați.</p></div>`);

export const linkSent = (email) => layout('Verificați emailul', html`<div class="card narrow">
<h1>Verificați emailul</h1>
<p>Dacă <strong>${email}</strong> este adresa unei școli înscrise, linkul de intrare ajunge în câteva minute. Este valabil 15 minute.</p>
<p class="muted">Nu a ajuns? Uitați-vă și în Spam sau întrebați persoana de la care aveți licența ce adresă este înscrisă.</p>
<p><a href="/">Înapoi</a></p></div>`);

// Email scanners open links: only the button uses it up.
export const confirmLink = (token) => layout('Intrare', html`<div class="card narrow">
<h1>Intrare</h1>
<form method="post" action="/link"><input type="hidden" name="t" value="${token}"><button>Intră în portal</button></form></div>`);

// --- What a school sees ------------------------------------------------------------------------

function versionLine(school, latest) {
  const { report } = school;
  if (!report) return 'Platforma nu este instalată încă.';
  if (!latest || !isNewer(latest.version, report.version)) return 'Aveți cea mai nouă versiune.';
  if (report.failedVersion === latest.version) return html`Versiunea ${latest.version} nu a pornit pe serverul școlii, așa că a rămas ${report.version}, cu toate datele. Suntem anunțați automat.`;
  return report.autoUpdate
    ? html`A apărut ${latest.version}. Se instalează singură la noapte.`
    : html`A apărut ${latest.version}. Actualizările automate sunt oprite pe server; o instalați cu <code>sudo moodle update</code>.`;
}

export const mySchools = ({ user, schools, releases, config, now }) => {
  const latest = releases[0];
  return layout(schools.length === 1 ? schools[0].name : 'Școlile mele', schools.map((school) => {
    const { report } = school;
    const state = licenseState(school, now);
    return html`<h1>${school.name}</h1>
${notice('warn', problemsOf(school, now).map((p) => p.text))}
<section><h2>Versiunea instalată</h2>
${report && html`<p class="code">${report.version}</p>`}
<p>${state === 'valid' || !report ? versionLine(school, latest) : 'Platforma merge mai departe, dar fără actualizări, până la reînnoirea licenței.'}</p>
${report && html`<dl>
<dt>Platforma</dt><dd>${report.works ? 'funcționează' : 'nu răspunde pe server'}</dd>
<dt>Ultimul semn de la server</dt><dd>${dateTime(report.at)}</dd></dl>`}
</section>
<section><h2>Licența</h2><dl>
<dt>Valabilă</dt><dd>${licenseTag(school, now)}</dd>
<dt>Codul se termină în</dt><dd>${school.codeHint}</dd></dl></section>
${!report && html`<section><h2>Instalare</h2>${installSteps(config)}</section>`}
${updates(school)}`;
  }).concat(html`<section><h2>Versiuni apărute</h2>
${releases.length === 0 && html`<p class="muted">Încă nu există nicio versiune publicată.</p>`}
${releases.map((r) => html`<h3>${r.version} ${schools.some((s) => s.report?.version === r.version) && html`<span class="tag good">instalată</span>`}</h3>
<p class="muted">${day(r.publishedAt.slice(0, 10))}</p>
<p class="notes">${r.notes || 'Îmbunătățiri și corecturi.'}</p>`)}</section>`), user);
};

const installSteps = (config) => html`<p>Pe serverul școlii (Ubuntu sau Debian, 8 GB memorie), rulați:</p>
${command(config)}
<p>Comanda cere codul de licență, adresa site-ului și emailul administratorului, apoi face singură restul.</p>`;

const updates = (school) => (school.history?.length > 0) && html`<section><h2>Istoric</h2><div class="scroll"><table>
<tr><th>Data</th><th>Ce s-a instalat</th></tr>
${school.history.map((h) => html`<tr><td>${dateTime(h.at)}</td><td>${h.from ? `${h.from} → ${h.to}` : `Instalare: ${h.to}`}</td></tr>`)}
</table></div></section>`;

// --- What the owner sees -----------------------------------------------------------------------

export const schoolList = ({ user, schools, releases, now }) => layout('Școli', html`<div class="top"><h1>Școli</h1><a class="button" href="/scoli/noua">Adaugă o școală</a></div>
<section>${schools.length === 0 ? html`<p class="muted">Nicio școală încă. Adăugați prima școală ca să primiți codul ei de licență.</p>` : html`<div class="scroll"><table>
<tr><th>Școala</th><th>Versiune</th><th>Stare</th><th>Licență</th><th>Ultimul semn</th></tr>
${schools.map((school) => {
    const problems = problemsOf(school, now);
    const { report } = school;
    return html`<tr><td><a href="/scoli/${school.id}">${school.name}</a></td>
<td>${report ? report.version : html`<span class="muted">neinstalată</span>`}${report && releases[0] && isNewer(releases[0].version, report.version) && html`<br><span class="muted">există ${releases[0].version}</span>`}</td>
<td>${problems.length ? problems.map((p) => html`<div class="problem">${p.text}</div>`) : report && html`<span class="tag good">în regulă</span>`}</td>
<td>${licenseTag(school, now)}</td>
<td>${report ? dateTime(report.at) : '–'}</td></tr>`;
  })}</table></div>`}</section>`, user);

const schoolFields = (values) => html`<label>Numele școlii<input name="name" value="${values.name}" maxlength="120" required></label>
<label>Emailuri<small>Cine poate intra în portal pentru școală. Mai multe adrese, despărțite prin virgulă.</small><input name="emails" value="${values.emails}" required></label>
<label>Licență valabilă până pe<input type="date" name="validUntil" value="${values.validUntil}" required></label>`;

export const newSchool = ({ user, values = {}, errors = [] }) => layout('Școală nouă', html`<h1>Școală nouă</h1><section>
${notice('bad', errors)}
<form method="post" action="/scoli">${schoolFields(values)}
<label><input type="checkbox" name="mail" value="da" ${values.mail !== false && html`checked`}>Trimite școlii pe email codul și comanda de instalare</label>
<button>Creează licența</button></form></section>`, user);

export const codeShown = ({ user, school, code, mailed, config }) => layout('Codul de licență', html`<h1>${school.name}</h1><section>
<h2>Codul de licență</h2>
<p class="code">${code}</p>
<p><strong>Se vede o singură dată.</strong> ${mailed ? html`L-am trimis și la ${school.emails.join(', ')}.` : 'Copiați-l acum și dați-l școlii.'} Dacă se pierde, puteți face altul.</p>
<h2>Instalare</h2>${installSteps(config)}
<p><a href="/scoli/${school.id}">Înapoi la școală</a></p></section>`, user);

export const schoolPage = ({ user, school, values, errors = [], now }) => {
  const { report } = school;
  const post = (action, label, kind = 'quiet') => html`<form method="post" action="/scoli/${school.id}/${action}"><button class="${kind}">${label}</button></form>`;
  return layout(school.name, html`<p><a href="/scoli">Toate școlile</a></p><h1>${school.name}</h1>
${notice('warn', problemsOf(school, now).map((p) => p.text))}
<section><h2>Serverul</h2>${report ? html`<dl>
<dt>Versiune</dt><dd>${report.version}</dd>
<dt>Platforma</dt><dd>${report.works ? 'funcționează' : 'nu răspunde'}</dd>
<dt>Actualizări automate</dt><dd>${report.autoUpdate ? 'pornite' : 'oprite'}</dd>
<dt>Ultimul semn</dt><dd>${dateTime(report.at)}</dd>
<dt>Ultima actualizare</dt><dd>${report.lastUpdate || '–'}</dd></dl>` : html`<p class="muted">Platforma nu a fost instalată încă cu această licență.</p>`}</section>
<section><h2>Date și licență</h2>
<p>${licenseTag(school, now)} <span class="muted">Codul se termină în ${school.codeHint}.</span></p>
${notice('bad', errors)}
<form method="post" action="/scoli/${school.id}">${schoolFields(values ?? { ...school, emails: school.emails.join(', ') })}<button>Salvează</button></form></section>
${updates(school)}
<section><h2>Alte acțiuni</h2><dl>
<dt>${post('cod', 'Cod nou')}</dt><dd>Dacă a fost pierdut sau dat altcuiva. Cel vechi nu mai merge, iar pe server se pune cu <code>sudo moodle license CODUL-NOU</code>.</dd>
${school.server && html`<dt>${post('server', 'Eliberează serverul')}</dt><dd>Dacă școala mută platforma pe alt server. O licență merge pe un singur server.</dd>`}
${school.blocked ? html`<dt>${post('reactivare', 'Reactivează')}</dt><dd>Serverul primește din nou actualizări.</dd>
<dt>${post('stergere', 'Șterge școala')}</dt><dd>Definitiv, cu tot istoricul ei din portal. Platforma de pe serverul școlii nu este atinsă.</dd>` : html`<dt>${post('suspendare', 'Suspendă licența')}</dt><dd>Platforma școlii merge mai departe, dar nu mai primește actualizări.</dd>`}
</dl></section>`, user);
};

export const releaseList = ({ user, releases, schools }) => layout('Versiuni', html`<h1>Versiuni</h1>
${releases.length === 0 && html`<section><p class="muted">Nicio versiune publicată încă. Apar aici singure, după ce publicați un tag.</p></section>`}
${releases.map((r) => html`<section><h2>${r.version} ${r.withdrawn && html`<span class="tag bad">retrasă</span>`}</h2>
<p class="muted">Publicată ${dateTime(r.publishedAt)} · instalată la ${schools.filter((s) => s.report?.version === r.version).length} din ${schools.filter((s) => s.report).length} școli</p>
<form method="post" action="/versiuni/${r.version}"><label>Ce e nou, pe înțelesul școlilor<textarea name="notes" rows="4" maxlength="4000">${r.notes}</textarea></label>
<div class="actions"><button>Salvează</button>
<button class="quiet" name="withdrawn" value="${r.withdrawn ? 'nu' : 'da'}">${r.withdrawn ? 'Oferă din nou' : 'Retrage'}</button></div></form>
${!r.withdrawn && html`<p class="muted">O versiune retrasă nu mai ajunge la alte școli. Cele care o au deja rămân cu ea.</p>`}</section>`)}`, user);

export const message = ({ user, title, text }) => layout(title, html`<div class="card narrow"><h1>${title}</h1><p>${text}</p><p><a href="/">Înapoi</a></p></div>`, user);
