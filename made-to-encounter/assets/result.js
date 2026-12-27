/* Result view. Reads the client-side outcome the quiz stored in sessionStorage
   ({ kind, suggested } — no scores). The result itself is never sent anywhere;
   the guide form below sends only the adult's details and the chosen way. */
import { COLLECTIONS, bySlug, shortName, followIndex } from './collections.js';
import { count } from './count.js';
import { WAYS_ART, wayImg } from './ways-art.js';
import { settle } from './print-settle.js';

const KINDS = ['single', 'tie', 'broad', 'unranked'];
function readResult() {
  try {
    const r = JSON.parse(sessionStorage.getItem('mte_result'));
    if (r && KINDS.includes(r.kind) && Array.isArray(r.suggested) && r.suggested.every(s => Object.hasOwn(bySlug, s))) return r;
  } catch {}
  return { kind: 'unranked', suggested: [] }; // direct visit / cleared storage: show all six
}
const result = readResult();
const suggested = result.kind === 'single' || result.kind === 'tie' ? result.suggested : [];

const reveal = document.getElementById('reveal');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/* Copy v3 · Part 3 results. Guides always shown in FOLLOW order. */
const label = (k, v) => `<li><span class="kicker">${k}</span>${v}</li>`;
const details = (c, cls) => `<ul class="${cls}">${label('Scripture', esc(c.ref))}${label('Invitation for kids', esc(c.invitation))}${label('Prayer', `“${esc(c.prayer)}”`)}</ul>`;

if (suggested.length === 1) {
  const c = bySlug[suggested[0]];
  reveal.className = 'reveal';
  reveal.style.setProperty('--c', `var(--${c.slug})`);
  reveal.style.setProperty('--w', WAYS_ART[c.slug].accent);
  reveal.innerHTML = `
    <div class="bloom" aria-hidden="true"></div>
    <figure class="reveal__art print" style="--r:-2.5deg">${wayImg(c.slug, { size: 'full', cls: 'print__img', sizes: '(min-width: 900px) 360px, min(72vw, 360px)', lazy: false })}</figure>
    <div>
      <h1>A place to begin</h1>
      <p class="reveal__lede">A good place to begin is <strong><span class="uline">${esc(c.name)}</span></strong>. ${esc(c.parent)} Share the Scripture and invitation below with your child. They can enjoy it with you or take it with them into their day.</p>
      <h2 class="reveal__guide">${esc(c.follow)} · ${esc(c.name)}</h2>
      ${details(c, 'reveal__acts')}
    </div>`;
} else {
  const tie = result.kind === 'tie';
  const list = tie ? [...suggested].sort((a, b) => followIndex(a) - followIndex(b)).map(s => bySlug[s]) : COLLECTIONS;
  // v3 has copy for one suggestion and for "no clear suggestion"; the two-way tie keeps its earlier heading.
  const head = tie
    ? `<h1 class="reveal__multi-h">Two good places to begin with Jesus</h1>`
    : `<h1 class="reveal__multi-h">Pick one way you’d like to begin.</h1>
       <p class="reveal__lede">Every one of these six is a way to enjoy time with Jesus, and none of them is better than another. Look through the guides and choose one you’d like to share with your child.</p>`;
  reveal.className = 'reveal reveal--multi';
  reveal.style.display = 'block';
  reveal.innerHTML = `
    ${head}
    <div class="multi ${list.length > 2 ? 'multi--six' : ''}">
      ${list.map(c => `<article class="multi__item print" style="--c:var(--${c.slug});--w:${WAYS_ART[c.slug].accent}">
        ${wayImg(c.slug, { cls: 'print__img multi__art', lazy: list.length > 2 })}
        <p class="kicker">${esc(c.letter)} · ${esc(c.follow)}</p>
        <h2><span class="way-name">${esc(c.name)}</span></h2>
        ${tie ? `<p class="multi__parent">${esc(c.parent)}</p>${details(c, 'multi__details')}`
              : `<p class="multi__parent">${esc(c.focus)}</p><p class="hint">${esc(c.ref)}</p>`}
      </article>`).join('')}
    </div>`;
}

settle(reveal);

/* Any way can be chosen for the guide */
let chosen = result.kind === 'single' ? suggested[0] : null; // ties/broad: the family picks
const anyList = document.getElementById('any-list');
const guideName = document.getElementById('guide-name');
const paint = () => {
  anyList.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.slug === chosen)));
  guideName.textContent = chosen ? bySlug[chosen].name : 'Choose a way above';
};
anyList.innerHTML = COLLECTIONS.map(c =>
  `<li><button type="button" data-slug="${c.slug}" style="--c:var(--${c.slug})">${esc(shortName(c))}</button></li>`).join('');
anyList.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { chosen = b.dataset.slug; paint(); setErr('guide', ''); } });
paint();

/* ---------- Guide request ----------
   The ONLY data that leaves the browser: firstName, surname, email, guide (way
   slug), marketingConsent and the empty honeypot. Never answers, results,
   age band, role or nickname — the server rejects any other key. */
const MSG = { // copy v2, Phase 3 microcopy
  firstName: 'Please add your first name.',
  surname: 'Please add your surname.',
  email: "That email address doesn't look right. Please check it and try again.",
  rate: 'Too many attempts. Please wait a few minutes and try again.',
  network: 'Something went wrong on our side. Please try again in a moment.',
  guide: 'Choose a way above', // approved D-05 label, reused when no way is picked
};
const form = document.getElementById('capture');
const send = document.getElementById('send');
const errs = { firstName: 'fn-err', surname: 'ln-err', email: 'em-err', guide: 'guide-err', form: 'form-err' };
const inputs = { firstName: document.getElementById('fn'), surname: document.getElementById('ln'), email: document.getElementById('em') };
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const SENT_KEY = 'mte_sent'; // "email|slug" already requested in this tab → no second request

function setErr(key, text) {
  const el = document.getElementById(errs[key]);
  el.textContent = text || '';
  el.hidden = !text;
  if (inputs[key]) inputs[key].setAttribute('aria-invalid', text ? 'true' : 'false');
}
const clearErrs = () => Object.keys(errs).forEach(k => setErr(k, ''));
const goThanks = slug => { location.href = new URL(`../thank-you/#guide=${slug}`, location.href).href; };

let sending = false;
form.addEventListener('submit', async e => {
  e.preventDefault();
  if (sending) return; // double-click / double-Enter → one request
  clearErrs();

  const fd = new FormData(form);
  const body = {
    firstName: String(fd.get('firstName') || '').trim(),
    surname: String(fd.get('surname') || '').trim(),
    email: String(fd.get('email') || '').trim().toLowerCase(),
    guide: chosen || '',
    marketingConsent: fd.get('marketingConsent') === 'on',
    website: String(fd.get('website') || ''),
  };

  const bad = [];
  if (!body.firstName) bad.push('firstName');
  if (!body.surname) bad.push('surname');
  if (!EMAIL_RE.test(body.email)) bad.push('email');
  if (!body.guide) bad.push('guide');
  if (bad.length) return showFieldErrors(bad);

  const sentKey = `${body.email}|${body.guide}`;
  try { if (sessionStorage.getItem(SENT_KEY) === sentKey) return goThanks(body.guide); } catch {}

  sending = true;
  send.disabled = true;
  send.setAttribute('aria-busy', 'true');
  try {
    const res = await fetch('/api/mte-guide', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      body: JSON.stringify(body),
    });
    if (res.ok) {
      try { sessionStorage.setItem(SENT_KEY, sentKey); } catch {}
      count('guide_request');
      return goThanks(body.guide);
    }
    if (res.status === 400) {
      const j = await res.json().catch(() => ({}));
      const fields = (j.fields || []).filter(f => f in MSG);
      if (fields.length) return showFieldErrors(fields);
    }
    setErr('form', res.status === 429 ? MSG.rate : MSG.network);
  } catch {
    setErr('form', MSG.network);
  } finally {
    sending = false;
    send.disabled = false;
    send.removeAttribute('aria-busy');
  }
});

function showFieldErrors(keys) {
  keys.forEach(k => setErr(k, MSG[k]));
  const first = keys[0];
  if (inputs[first]) inputs[first].focus();
  else if (first === 'guide') anyList.querySelector('button')?.focus();
}
