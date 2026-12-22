// What all the portal's pages share: how they look, their frame, and the pieces they are made of.
import { createHash } from 'node:crypto';
import { html } from './html.mjs';

const STYLE = `
:root{color-scheme:light;--page:#f8f6f5;--card:#fffefd;--soft:#f3efec;--line:#e7e1dd;--field:#8b929e;--ink:#1f2733;--muted:#586272;--accent:#c2410b;--accent-dark:#9a3412;--accent-soft:#fdefe7;--good:#0b5d44;--good-soft:#dcf3e8;--warn:#85380b;--warn-soft:#ffefdb;--bad:#9b1c1c;--bad-soft:#fde8e6}
*{box-sizing:border-box}
[hidden]{display:none!important}
body{margin:0;background:var(--page);color:var(--ink);font:1rem/1.55 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif}
a{color:var(--accent)}
a:hover{color:var(--accent-dark)}
svg{display:block;flex:none;width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}

.bar{background:var(--card);border-bottom:1px solid var(--line)}
.bar>div{display:flex;flex-wrap:wrap;align-items:center;gap:8px 24px;max-width:920px;margin:0 auto;padding:12px 24px}
.brand{display:flex;align-items:center;gap:12px;color:var(--ink);font-weight:700;text-decoration:none}
.brand:hover{color:var(--ink)}
.brand svg{width:36px;height:36px;padding:7px;border-radius:10px;background:var(--accent);color:var(--card)}
.bar nav{display:flex;gap:4px}
.bar nav a{padding:8px 14px;border-radius:8px;color:var(--muted);font-weight:600;text-decoration:none;transition:background-color 150ms ease}
.bar nav a:hover{background:var(--soft);color:var(--ink)}
.bar nav a[aria-current]{background:var(--accent-soft);color:var(--accent-dark)}
.me{display:flex;align-items:center;gap:16px;margin-left:auto;color:var(--muted);font-size:.875rem;overflow-wrap:anywhere}

main{max-width:920px;margin:0 auto;padding:40px 24px 72px}
main.narrow{max-width:480px;padding-top:64px}
h1,h2,h3{line-height:1.2;text-wrap:balance}
h1{font-size:1.875rem;letter-spacing:-.015em;margin:0}
h2{font-size:1.125rem;margin:0 0 16px}
.card>h1{margin-bottom:12px}
h3{font-size:1rem;margin:0 0 4px}
p{max-width:68ch;margin:0 0 16px}
p:last-child{margin-bottom:0}
code{font:.9375em ui-monospace,Menlo,Consolas,monospace;overflow-wrap:anywhere}
.muted{color:var(--muted)}
.small{font-size:.875rem}
.back{display:inline-flex;align-items:center;gap:6px;margin-bottom:16px;font-weight:600;text-decoration:none}
.back svg{width:18px;height:18px}
.top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px;margin-bottom:32px}
.top p{margin:4px 0 0}
.card .top{align-items:flex-start;margin-bottom:12px}
.card .top h2{margin:0}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:24px;margin:0 0 24px}
.group{margin:0 0 12px;font-size:.875rem;font-weight:600;color:var(--muted)}

.rows{list-style:none;margin:0 0 32px;padding:0;background:var(--card);border:1px solid var(--line);border-radius:16px;overflow:hidden}
.rows li+li{border-top:1px solid var(--line)}
.rows a{display:grid;grid-template-columns:1fr auto 20px;align-items:center;gap:4px 16px;padding:18px 24px;color:inherit;text-decoration:none;transition:background-color 150ms ease}
.rows a:hover{background:var(--soft)}
.rows a>svg{width:20px;height:20px;color:var(--muted)}
.rows strong{display:block;font-size:1.0625rem}
.rows .muted,.rows .problem{display:block;font-size:.875rem}
.problem{color:var(--warn)}

.tag{display:inline-block;padding:3px 12px;border-radius:99px;background:var(--soft);color:var(--muted);font-size:.875rem;font-weight:600;white-space:nowrap}
.tag.good{background:var(--good-soft);color:var(--good)}
.tag.warn{background:var(--warn-soft);color:var(--warn)}
.tag.bad{background:var(--bad-soft);color:var(--bad)}

.notice{display:flex;gap:16px;padding:20px 24px;margin:0 0 24px;border-radius:16px;background:var(--soft)}
.notice>div{min-width:0}
.notice p{margin:4px 0 0}
.notice h2{margin:0;font-size:1.25rem}
.notice h3{margin:16px 0 0}
.notice :first-child{margin-top:0}
.notice.good{background:var(--good-soft)}
.notice.good>svg,.notice.good h2{color:var(--good)}
.notice.warn{background:var(--warn-soft)}
.notice.warn>svg,.notice.warn h2{color:var(--warn)}
.notice.bad{background:var(--bad-soft)}
.notice.bad>svg,.notice.bad h2{color:var(--bad)}

.facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:20px 32px;margin:0}
.facts dt{color:var(--muted);font-size:.875rem}
.facts dd{margin:0;font-weight:600;overflow-wrap:anywhere}
.facts small{display:block;font-weight:400;font-size:.875rem;color:var(--muted)}

.steps{list-style:none;counter-reset:step;margin:0;padding:0}
.steps>li{counter-increment:step;position:relative;padding:0 0 24px 48px}
.steps>li:last-child{padding-bottom:0}
.steps>li:before{content:counter(step);position:absolute;left:0;top:-3px;width:32px;height:32px;border-radius:50%;background:var(--accent-soft);color:var(--accent-dark);font-weight:700;line-height:32px;text-align:center}
.copy{display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin:12px 0;padding:12px 12px 12px 16px;border-radius:12px;background:var(--soft)}
.copy code{flex:1 1 240px;user-select:all}
.copy.big code{font-size:1.25rem;font-weight:600}
.copy button{min-width:112px}

form{max-width:560px}
label{display:block;margin:0 0 20px;font-weight:600}
label small{display:block;margin-top:2px;color:var(--muted);font-size:.875rem;font-weight:400}
input,textarea{display:block;width:100%;min-height:46px;margin-top:8px;padding:10px 14px;border:1px solid var(--field);border-radius:10px;background:var(--card);color:inherit;font:inherit;font-weight:400}
input[type=date]{max-width:220px}
textarea{resize:vertical}
.check{display:grid;grid-template-columns:20px 1fr;gap:0 12px;align-items:start}
.check input{width:20px;height:20px;min-height:0;margin:2px 0 0;accent-color:var(--accent)}
button,.button{display:inline-block;min-height:46px;padding:10px 20px;border:1px solid var(--accent);border-radius:10px;background:var(--accent);color:var(--card);font:inherit;font-weight:600;text-align:center;text-decoration:none;cursor:pointer;transition:background-color 150ms ease,border-color 150ms ease}
button:hover,.button:hover{background:var(--accent-dark);border-color:var(--accent-dark);color:var(--card)}
button:active,.button:active{transform:translateY(1px)}
button.quiet{background:var(--card);border-color:var(--field);color:var(--ink)}
button.quiet:hover{background:var(--soft);border-color:var(--ink)}
button.danger{background:var(--bad);border-color:var(--bad)}
button.danger:hover{background:#7f1616;border-color:#7f1616}
button.link{min-height:0;padding:4px 0;border:0;background:none;color:var(--accent);text-decoration:underline}
button.link:hover{background:none;color:var(--accent-dark)}
.wide button{width:100%}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.rows a:focus-visible{outline-offset:-3px;border-radius:16px}

details{border-top:1px solid var(--line)}
details:first-of-type{border-top:0}
summary{display:flex;align-items:center;gap:12px;padding:14px 0;font-weight:600;cursor:pointer;list-style:none}
summary::-webkit-details-marker{display:none}
summary:hover{color:var(--accent-dark)}
summary svg{width:18px;height:18px;margin-left:auto;color:var(--muted);transition:transform 150ms ease}
details[open]>summary svg{transform:rotate(90deg)}
details>div{padding:0 0 20px}
.card>details:last-child>div,.card>details:last-child:not([open])>summary{padding-bottom:0}
.card>details:first-of-type:last-of-type>summary{padding:0}
.card>details[open]:first-of-type:last-of-type>summary{padding-bottom:16px}
.history{list-style:none;margin:0;padding:0}
.history li{display:flex;flex-wrap:wrap;justify-content:space-between;gap:0 24px;padding:8px 0;font-variant-numeric:tabular-nums}
.news{padding:20px 0;border-top:1px solid var(--line)}
.news:first-of-type{padding-top:0;border-top:0}
.news:last-child{padding-bottom:0}
.news h3{display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px}
.notes{white-space:pre-line}
@media(max-width:600px){
.bar>div,main{padding-left:16px;padding-right:16px}
main{padding-top:24px}
main.narrow{padding-top:32px}
.me{width:100%;margin:0;justify-content:space-between}
h1{font-size:1.5rem}
.top .button{width:100%}
.card,.notice{padding:20px 16px}
.notice{gap:12px}
.rows a{grid-template-columns:1fr 20px;padding:16px}
.rows .tag{grid-row:2;justify-self:start}
.copy button{width:100%}
}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}
`;

// The only script: buttons that copy a code or a command. Without it they stay hidden, and one click
// on the text selects all of it. A browser that keeps its clipboard closed gets the older way, and
// after that the text is left selected.
const SCRIPT = `
for (const button of document.querySelectorAll('[data-copy]')) {
  button.hidden = false;
  button.addEventListener('click', async () => {
    const text = document.getElementById(button.dataset.copy);
    let copied = true;
    try {
      await navigator.clipboard.writeText(text.textContent);
    } catch {
      getSelection().selectAllChildren(text);
      copied = document.execCommand('copy');
    }
    button.textContent = copied ? 'Copiat' : 'Apăsați Ctrl+C';
    setTimeout(() => { button.textContent = 'Copiază'; }, copied ? 2000 : 6000);
  });
}
`;

const sha256 = (text) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;
/** The browser takes this style and this script, and no other. */
export const CONTENT_POLICY = `default-src 'none'; style-src ${sha256(STYLE)}; script-src ${sha256(SCRIPT)}; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`;

const icon = (path) => html`<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
export const icons = {
  school: icon(html`<path d="M12 4 2 9l10 5 10-5z"/><path d="M6 11.5V17c3.5 2.7 8.500 2.7 12 0v-5.500"/>`),
  check: icon(html`<circle cx="12" cy="12" r="10"/><path d="m8 12.500 2.700 2.700L16 9.500"/>`),
  alert: icon(html`<circle cx="12" cy="12" r="10"/><path d="M12 7v6M12 16.500v.01"/>`),
  mail: icon(html`<rect x="2" y="4" width="20" height="16" rx="3"/><path d="m3 7 9 6 9-6"/>`),
  next: icon(html`<path d="m9 5 7 7-7 7"/>`),
  back: icon(html`<path d="m15 5-7 7 7 7"/>`),
};

/**
 * A whole page. `at` is the menu entry it belongs to; `narrow` is for one small form; `copies` says
 * that it has a copyBox. The style and the script are put in as they are: their hash is compared.
 */
export function layout(title, content, { user, at, narrow, copies } = {}) {
  const entry = (path, name) => html`<a href="${path}" ${at === path && html`aria-current="page"`}>${name}</a>`;
  const body = html`<header class="bar"><div><a class="brand" href="/">${icons.school}Portalul școlilor</a>
${user?.owner && html`<nav>${entry('/scoli', 'Școli')}${entry('/versiuni', 'Versiuni')}</nav>`}
${user && html`<div class="me"><span>${user.email}</span><form method="post" action="/iesire"><button class="link">Ieșire</button></form></div>`}
</div></header><main ${narrow && html`class="narrow"`}>${content}</main>`;
  return `<!doctype html><html lang="ro"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${html`${title}`} · Portalul școlilor</title><style>${STYLE}</style></head><body>${body}${copies ? `<script>${SCRIPT}</script>` : ''}</body></html>`;
}

/** kind: good, warn or bad. */
export const notice = (kind, content) =>
  html`<div class="notice ${kind}" ${kind === 'bad' && html`role="alert"`}>${kind === 'good' ? icons.check : icons.alert}<div>${content}</div></div>`;

export const errorsIn = (errors) => errors.length > 0 && notice('bad', errors.map((text) => html`<p>${text}</p>`));

export const copyBox = (id, text, kind) =>
  html`<div class="copy ${kind}"><code id="${id}">${text}</code><button type="button" class="quiet" data-copy="${id}" aria-live="polite" hidden>Copiază</button></div>`;

/** Something that opens on a click, for what is needed rarely or must not be done by mistake. */
export const more = (title, content, open) =>
  html`<details ${open && html`open`}><summary>${title}${icons.next}</summary><div>${content}</div></details>`;
