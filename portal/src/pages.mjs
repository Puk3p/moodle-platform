// The portal's pages. In Romanian, for the schools and the owner.
import { ago, count, dateTime, day, versionName } from './format.mjs';
import { problemsOf } from './health.mjs';
import { html } from './html.mjs';
import { copyBox, errorsIn, icons, layout, more, notice } from './layout.mjs';
import { daysLeft, licenseState, WARN_DAYS } from './licenses.mjs';
import { isNewer } from './versions.mjs';

const NO_NOTES = 'Îmbunătățiri și corecturi.';

/** What a change says after it was made, by the word in the address. */
const DONE = new Map(Object.entries({
  salvat: 'Modificările au fost salvate.',
  suspendata: 'Licența este suspendată. Serverul școlii nu mai primește actualizări.',
  reactivata: 'Licența merge din nou.',
  eliberat: 'Serverul a fost eliberat. Codul poate fi folosit acum pe alt server.',
  stearsa: 'Școala a fost ștearsă din portal.',
  retrasa: 'Versiunea a fost retrasă. Nu mai ajunge la alte școli.',
  oferita: 'Versiunea ajunge din nou la școli.',
}));
const doneNotice = (done) => DONE.has(done) && html`<div role="status">${notice('good', html`<p>${DONE.get(done)}</p>`)}</div>`;

/** How a school is doing, in two or three words. */
function stateOf(school, now) {
  const license = licenseState(school, now);
  if (license === 'blocked') return { kind: '', label: 'Suspendată' };
  if (license === 'expired') return { kind: 'bad', label: 'Licență expirată' };
  if (problemsOf(school, now).length) return { kind: 'warn', label: 'De verificat' };
  return school.report ? { kind: 'good', label: 'În regulă' } : { kind: '', label: 'Neinstalată încă' };
}
const stateTag = ({ kind, label }) => html`<span class="tag ${kind}">${label}</span>`;

/** What to do about a problem: `mine` when the school itself reads it. */
function adviceFor(problem, mine) {
  const status = html`Pe server, <code>sudo moodle status</code> arată ce se întâmplă.`;
  switch (problem.key.split(':')[0]) {
    case 'expired':
    case 'expires':
      return mine ? 'Pentru prelungire, vorbiți cu persoana de la care aveți licența.' : 'Ca s-o prelungiți, alegeți mai jos altă dată.';
    case 'silent':
      return mine ? 'Verificați dacă serverul este pornit și are internet.' : 'Întrebați școala dacă serverul este pornit și are internet.';
    case 'down':
      return status;
    case 'failed':
      return mine
        ? 'Nu aveți nimic de făcut: toate datele sunt la locul lor, iar noi suntem anunțați automat.'
        : 'Școala are toate datele. Dacă se întâmplă la mai multe școli, retrageți versiunea.';
    default:
      return '';
  }
}
const problemList = (problems, mine) => problems.map((p) => html`<h3>${p.text}</h3><p>${adviceFor(p, mine)}</p>`);

function licenseEnd(school, now) {
  const left = daysLeft(school, now);
  if (left < 0) return 'a expirat';
  if (left === 0) return 'expiră astăzi';
  return left <= WARN_DAYS ? `mai ${left === 1 ? 'este' : 'sunt'} ${count(left, 'zi', 'zile')}` : '';
}

const command = (config) => copyBox('comanda', `curl -fsSL ${config.url}/install.sh | sudo bash`);

const history = (school) => school.history?.length > 0 && html`<section class="card">${more('Istoricul actualizărilor', html`<ul class="history">
${school.history.map((h) => html`<li><span>${h.from ? `De la ${versionName(h.from)} la ${versionName(h.to)}` : `Instalare, versiunea ${versionName(h.to)}`}</span><span class="muted">${dateTime(h.at)}</span></li>`)}
</ul>`)}</section>`;

// --- Signing in --------------------------------------------------------------------------------

export const signIn = ({ error } = {}) => layout('Intrare', html`<section class="card wide">
<h1>Bine ați venit!</h1>
<p>Scrieți adresa de email înscrisă la noi și vă trimitem un link cu care intrați. Nu aveți nevoie de parolă.</p>
${errorsIn(error ? [error] : [])}
<form method="post" action="/intrare">
<label>Adresa de email<input type="email" name="email" autocomplete="email" required autofocus></label>
<button>Trimite-mi linkul</button>
</form></section>`, { narrow: true });

export const linkSent = (email) => layout('Verificați emailul', html`<section class="card">
<h1>Uitați-vă în email</h1>
<p>Dacă <strong>${email}</strong> este înscrisă la noi, primiți în câteva minute un link de intrare.</p>
<ol class="steps">
<li>Deschideți emailul de la Portalul școlilor.</li>
<li>Apăsați linkul din el. Este valabil 15 minute.</li>
</ol></section>
<section class="card">${more('Nu a ajuns nimic?', html`<p>Uitați-vă și în Spam. Dacă nu este nici acolo, întrebați persoana de la care aveți licența ce adresă a înscris pentru școală.</p>
<p><a href="/">Încercați cu altă adresă</a></p>`)}</section>`, { narrow: true });

// Email scanners open links: only the button uses it up.
export const confirmLink = (token) => layout('Intrare', html`<section class="card wide">
<h1>Mai aveți un pas</h1>
<p>Apăsați butonul ca să intrați. Rămâneți conectat 7 zile pe acest dispozitiv.</p>
<form method="post" action="/link"><input type="hidden" name="t" value="${token}"><button autofocus>Intră în portal</button></form></section>`, { narrow: true });

// --- What a school sees ------------------------------------------------------------------------

function versionLine(school, latest) {
  const { report } = school;
  if (!latest || !isNewer(latest.version, report.version)) return 'Aveți cea mai nouă versiune.';
  const name = versionName(latest.version);
  return report.autoUpdate
    ? html`A apărut versiunea ${name}. Se instalează singură la noapte.`
    : html`A apărut versiunea ${name}. Actualizările automate sunt oprite; o instalați pe server cu <code>sudo moodle update</code>.`;
}

/** The first thing a school reads: whether all is well, and if not, what to do. */
function schoolState(school, latest, now) {
  const license = licenseState(school, now);
  if (license === 'blocked') {
    return notice('warn', html`<h2>Licența este suspendată</h2><p>Platforma merge mai departe, dar nu mai primește actualizări. Vorbiți cu persoana de la care aveți licența.</p>`);
  }
  const problems = problemsOf(school, now);
  const { report } = school;
  const news = report && license === 'valid' && report.failedVersion !== latest?.version && html`<p>${versionLine(school, latest)}</p>`;
  if (problems.length) {
    return notice(license === 'expired' ? 'bad' : 'warn', html`<h2>${problems.length === 1 ? 'Un lucru de verificat' : `${count(problems.length, 'lucru', 'lucruri')} de verificat`}</h2>
${problemList(problems, true)}
${license === 'expired' && report && html`<p>Până atunci, platforma merge mai departe, dar fără actualizări.</p>`}${news}`);
  }
  return report && notice('good', html`<h2>Totul este în regulă</h2>${news}`);
}

const installSteps = (config) => html`<ol class="steps">
<li><h3>Pregătiți serverul</h3><p>Un calculator sau un server cu Ubuntu ori Debian și 8 GB memorie, conectat la internet.</p></li>
<li><h3>Rulați comanda</h3><p>Copiați-o și lipiți-o în terminalul serverului:</p>${command(config)}</li>
<li><h3>Răspundeți la întrebări</h3><p>Vă cere codul de licență, adresa site-ului și emailul administratorului. Restul face singură.</p></li>
</ol>`;

const oneSchool = (school, { latest, config, now }) => {
  const { report } = school;
  const end = licenseEnd(school, now);
  return html`<div class="top"><h1>${school.name}</h1></div>
${schoolState(school, latest, now)}
${!report && html`<section class="card"><h2>Instalați platforma</h2>${installSteps(config)}</section>`}
<section class="card"><h2>Pe scurt</h2><dl class="facts">
<div><dt>Versiunea instalată</dt><dd>${report ? versionName(report.version) : 'încă niciuna'}</dd></div>
${report && html`<div><dt>Platforma</dt><dd>${report.works ? 'Funcționează' : 'Nu răspunde'}<small>verificată ${ago(report.at, now)}</small></dd></div>`}
<div><dt>Licență până pe</dt><dd>${day(school.validUntil)}${end && html`<small>${end}</small>`}</dd></div>
<div><dt>Codul se termină în</dt><dd>${school.codeHint}</dd></div>
</dl></section>
${history(school)}`;
};

export const mySchools = ({ user, schools, releases, config, now }) =>
  layout(schools.length === 1 ? schools[0].name : 'Școlile mele', html`${schools.map((school) => oneSchool(school, { latest: releases[0], config, now }))}
<section class="card"><h2>Ce e nou în platformă</h2>
${releases.length === 0 && html`<p class="muted">Aici apar versiunile noi, cu ce aduce fiecare.</p>`}
${releases.map((r) => html`<article class="news"><h3>Versiunea ${versionName(r.version)} ${schools.some((s) => s.report?.version === r.version) && html`<span class="tag good">o aveți</span>`}</h3>
<p class="muted small">${day(r.publishedAt.slice(0, 10))}</p>
<p class="notes">${r.notes || NO_NOTES}</p></article>`)}</section>`, { user, copies: schools.some((s) => !s.report) });

// --- What the owner sees -----------------------------------------------------------------------

function schoolRow(school, { latest, now }) {
  const problems = problemsOf(school, now);
  const { report } = school;
  const facts = [
    report && `Versiunea ${versionName(report.version)}${latest && isNewer(latest.version, report.version) ? ` (există ${versionName(latest.version)})` : ''}`,
    `Licență până pe ${day(school.validUntil)}`,
  ].filter(Boolean).join(' · ');
  return html`<li><a href="/scoli/${school.id}"><span><strong>${school.name}</strong>
${problems.map((p) => html`<span class="problem">${p.text}</span>`)}
${problems.length === 0 && html`<span class="muted">${facts}</span>`}</span>${stateTag(stateOf(school, now))}${icons.next}</a></li>`;
}

export const schoolList = ({ user, schools, releases, done, now }) => {
  const add = html`<a class="button" href="/scoli/noua">Adaugă o școală</a>`;
  if (!schools.length) {
    return layout('Școli', html`${doneNotice(done)}<div class="top"><h1>Școli</h1></div><section class="card">
<h2>Adăugați prima școală</h2>
<ol class="steps">
<li><h3>Scrieți numele și emailul școlii</h3><p>Primiți pe loc un cod de licență.</p></li>
<li><h3>Trimiteți școlii codul și comanda de instalare</h3><p>Le puteți trimite direct din portal.</p></li>
<li><h3>Urmăriți de aici</h3><p>Vedeți ce versiune are fiecare școală și dacă are nevoie de ceva.</p></li>
</ol><p></p>${add}</section>`, { user, at: '/scoli' });
  }
  const urgent = schools.filter((s) => problemsOf(s, now).length);
  const others = schools.filter((s) => !urgent.includes(s));
  const rows = (list) => html`<ul class="rows">${list.map((s) => schoolRow(s, { latest: releases[0], now }))}</ul>`;
  return layout('Școli', html`${doneNotice(done)}<div class="top"><div><h1>Școli</h1>
<p class="muted">${count(schools.length, 'școală', 'școli')}${urgent.length === 0 && ', nicio problemă'}</p></div>${add}</div>
${urgent.length > 0 && html`<h2 class="group">De verificat (${urgent.length})</h2>${rows(urgent)}`}
${others.length > 0 && html`${urgent.length > 0 && html`<h2 class="group">Celelalte</h2>`}${rows(others)}`}`, { user, at: '/scoli' });
};

const schoolFields = (values, end) => html`<label>Numele școlii<input name="name" value="${values.name}" maxlength="120" required></label>
<label>Cine intră în portal<small>Adresele de email ale școlii. Dacă sunt mai multe, despărțiți-le prin virgulă.</small><input name="emails" value="${values.emails}" inputmode="email" autocapitalize="none" required></label>
<label>Licența este valabilă până pe<small>${end && `${end[0].toUpperCase()}${end.slice(1)}. `}O puteți prelungi oricând.</small><input type="date" name="validUntil" value="${values.validUntil}" required></label>`;

export const newSchool = ({ user, values, errors = [] }) => layout('Școală nouă', html`<a class="back" href="/scoli">${icons.back}Toate școlile</a>
<div class="top"><h1>Școală nouă</h1></div><section class="card">
${errorsIn(errors)}
<form method="post" action="/scoli">${schoolFields(values)}
<label class="check"><input type="checkbox" name="mail" value="da" ${values.mail !== false && html`checked`}><span>Trimite școlii codul pe email<small>Împreună cu comanda de instalare.</small></span></label>
<button>Creează licența</button></form></section>`, { user, at: '/scoli' });

/** mailed: true, false when it could not be sent, undefined when nobody asked for it. */
export const codeShown = ({ user, school, code, mailed, config }) => layout('Codul de licență', html`<a class="back" href="/scoli/${school.id}">${icons.back}${school.name}</a>
<div class="top"><h1>Codul de licență este gata</h1></div>
${mailed === true && notice('good', html`<p>L-am trimis, cu tot cu pașii de instalare, la ${school.emails.join(', ')}.</p>`)}
${mailed === false && notice('bad', html`<h2>Emailul nu a putut fi trimis</h2><p>Școala nu a primit nimic. Copiați codul și comanda de mai jos și trimiteți-le dumneavoastră.</p>`)}
<section class="card"><h2>Codul pentru ${school.name}</h2>
${copyBox('cod', code, 'big')}
<p><strong>Îl vedeți doar acum.</strong> Copiați-l înainte să închideți pagina. Dacă se pierde, faceți altul din pagina școlii.</p></section>
<section class="card">${school.report
    ? html`<h2>Pe serverul școlii</h2><p>Platforma este deja instalată, așa că trebuie doar schimbat codul:</p>${copyBox('comanda', `sudo moodle license ${code}`)}`
    : html`<h2>Ce face școala</h2>${installSteps(config)}`}</section>`, { user, at: '/scoli', copies: true });

export const schoolPage = ({ user, school, values, errors = [], done, now }) => {
  const { report } = school;
  const problems = problemsOf(school, now);
  const end = licenseEnd(school, now);
  const action = (path, title, text, button, kind = 'quiet') => more(title, html`<p>${text}</p>
<form method="post" action="/scoli/${school.id}/${path}"><button class="${kind}">${button}</button></form>`);
  return layout(school.name, html`<a class="back" href="/scoli">${icons.back}Toate școlile</a>
${doneNotice(done)}
<div class="top"><h1>${school.name}</h1>${stateTag(stateOf(school, now))}</div>
${problems.length > 0 && notice(licenseState(school, now) === 'expired' ? 'bad' : 'warn', problemList(problems, false))}
<section class="card"><h2>Serverul școlii</h2>${report ? html`<dl class="facts">
<div><dt>Versiunea instalată</dt><dd>${versionName(report.version)}</dd></div>
<div><dt>Platforma</dt><dd>${report.works ? 'Funcționează' : 'Nu răspunde'}</dd></div>
<div><dt>Actualizări automate</dt><dd>${report.autoUpdate ? 'Pornite' : 'Oprite'}</dd></div>
<div><dt>Ultimul semn</dt><dd>${ago(report.at, now)}</dd></div></dl>` : html`<p class="muted">Școala nu a instalat încă platforma. După instalare, vedeți aici versiunea și dacă totul merge.</p>`}</section>
<section class="card"><h2>Date și licență</h2>
${errorsIn(errors)}
<form method="post" action="/scoli/${school.id}">${schoolFields(values ?? { ...school, emails: school.emails.join(', ') }, end)}
<button>Salvează</button></form>
<p></p><p class="muted small">Codul de licență se termină în ${school.codeHint}.</p></section>
${history(school)}
<section class="card"><h2>Alte acțiuni</h2>
${action('cod', 'Fă un cod nou', 'Pentru un cod pierdut sau ajuns la altcineva. Codul de acum nu va mai merge, iar pe server trebuie pus cel nou.', 'Înlocuiește codul')}
${school.server && action('server', 'Mută platforma pe alt server', 'O licență merge pe un singur server. După ce îl eliberați pe cel de acum, codul poate fi folosit pe altul.', 'Eliberează serverul')}
${school.blocked
    ? html`${action('reactivare', 'Reactivează licența', 'Serverul școlii primește din nou actualizări.', 'Reactivează')}
${action('stergere', 'Șterge școala', 'Definitiv, cu tot istoricul ei din portal. Platforma de pe serverul școlii nu este atinsă.', 'Șterge definitiv', 'danger')}`
    : action('suspendare', 'Suspendă licența', 'Platforma școlii merge mai departe, dar nu mai primește actualizări. Cât timp e suspendată, o puteți reactiva oricând sau puteți șterge școala.', 'Suspendă licența', 'danger')}
</section>`, { user, at: '/scoli' });
};

export const releaseList = ({ user, releases, schools, done }) => {
  const installed = schools.filter((s) => s.report);
  const newest = releases.find((r) => !r.withdrawn);
  return layout('Versiuni', html`${doneNotice(done)}<div class="top"><div><h1>Versiuni</h1>
<p class="muted">Școlile văd în portal ce scrieți aici.</p></div></div>
${releases.length === 0 && html`<section class="card"><h2>Nicio versiune publicată încă</h2><p class="muted">Apar aici singure, după ce publicați una pe GitHub.</p></section>`}
${releases.map((r) => {
    const action = `/versiuni/${r.version}`;
    const has = installed.filter((s) => s.report.version === r.version).length;
    return html`<section class="card"><div class="top"><div><h2>Versiunea ${versionName(r.version)}</h2>
<p class="muted small">Publicată pe ${dateTime(r.publishedAt)}${installed.length > 0 && ` · instalată la ${has} din ${count(installed.length, 'școală', 'școli')}`}</p></div>
${r.withdrawn ? html`<span class="tag bad">Retrasă</span>` : r === newest && html`<span class="tag good">Cea mai nouă</span>`}</div>
<p class="notes">${r.notes || html`<span class="muted">Nu ați scris ce e nou. Școlile văd: „${NO_NOTES}”</span>`}</p>
${more(r.notes ? 'Schimbă textul' : 'Scrie ce e nou', html`<form method="post" action="${action}"><label>Ce e nou, pe înțelesul școlilor<textarea name="notes" rows="4" maxlength="4000">${r.notes}</textarea></label><button>Salvează</button></form>`)}
${r.withdrawn
    ? more('Oferă din nou versiunea', html`<p>Școlile o primesc din nou la următoarea actualizare.</p><form method="post" action="${action}"><button class="quiet" name="withdrawn" value="nu">Oferă din nou</button></form>`)
    : more('Retrage versiunea', html`<p>Dacă are o problemă. Nu mai ajunge la alte școli, iar cele care o au deja rămân cu ea.</p><form method="post" action="${action}"><button class="danger" name="withdrawn" value="da">Retrage versiunea</button></form>`)}</section>`;
  })}`, { user, at: '/versiuni' });
};

export const message = ({ user, title, text }) => layout(title, html`<section class="card"><h1>${title}</h1><p>${text}</p><a class="button" href="/">Înapoi la început</a></section>`, { user, narrow: true });
