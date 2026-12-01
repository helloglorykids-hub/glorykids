/* Result view. Reads the client-side outcome the quiz stored in sessionStorage
   ({ kind, suggested } — no scores). The result itself is never sent anywhere;
   the guide form below sends only the adult's details and the chosen way. */
import { COLLECTIONS, bySlug, shortName } from './collections.js';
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
const blurb = c => `<p>${esc(c.blurb)}</p>`;
const acts = (c, cls) => `<ul class="${cls}">${c.activities.map(a => `<li>${esc(a)}</li>`).join('')}</ul>`;

if (suggested.length === 1) {
  const c = bySlug[suggested[0]];
  reveal.className = 'reveal';
  reveal.style.setProperty('--c', `var(--${c.slug})`);
  reveal.style.setProperty('--w', WAYS_ART[c.slug].accent);
  reveal.innerHTML = `
    <div class="bloom" aria-hidden="true"></div>
    <figure class="reveal__art print" style="--r:-2.5deg">${wayImg(c.slug, { size: 'full', cls: 'print__img', sizes: '(min-width: 900px) 360px, min(72vw, 360px)', lazy: false })}</figure>
    <div>
      <h1>Try the <span class="uline">${esc(shortName(c))}</span> way!</h1>
      <div style="margin-top:18px;max-width:46ch">${blurb(c)}</div>
      ${acts(c, 'reveal__acts')}
    </div>`;
} else {
  const list = result.kind === 'tie' ? suggested.map(s => bySlug[s]) : COLLECTIONS;
  const heading = {
    tie: 'Two good places to begin with Jesus',
    broad: 'Many ways to meet Jesus. Begin wherever you like.',
    unranked: 'Every way is open to your child. Begin anywhere.',
  }[result.kind];
  reveal.className = 'reveal reveal--multi';
  reveal.style.display = 'block';
  reveal.innerHTML = `
    <h1 style="font-size:clamp(2.25rem,8vw,3.75rem);margin-bottom:24px">${esc(heading)}</h1>
    <div class="multi ${list.length > 2 ? 'multi--six' : ''}">
      ${list.map(c => `<article class="multi__item print" style="--c:var(--${c.slug});--w:${WAYS_ART[c.slug].accent}">
        ${wayImg(c.slug, { cls: 'print__img multi__art', lazy: list.length > 2 })}
        <h2><span class="way-name">${esc(c.name)}</span></h2><p class="hint">${esc(c.sense)} · ${esc(c.ref)}</p>${acts(c, '')}</article>`).join('')}
    </div>`;
}

settle(reveal);

/* Any way can be chosen for the guide */
let chosen = result.kind === 'single' ? suggested[0] : null; // ties/broad: the family picks
const anyList = document.getElementById('any-list');
const guideName = document.getElementById('guide-name');
const paint = () => {
  anyList.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.slug === chosen)));
  guideName.textContent = chosen ? `${bySlug[chosen].name} way` : 'Choose a way above';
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
  email: "That email address doesn't look right. Please check it and try again.",
  rate: 'Too many attempts. Please wait a few minutes and try again.',
  network: 'Something went wrong on our side. Please try again in a moment.',
  guide: 'Choose a way above', // approved D-05 label, reused when no way is picked
};
const form = document.getElementById('capture');
const send = document.getElementById('send');
const errs = { firstName: 'fn-err', email: 'em-err', guide: 'guide-err', form: 'form-err' };
const inputs = { firstName: document.getElementById('fn'), email: document.getElementById('em') };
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
