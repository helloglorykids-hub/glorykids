/* Result view: one guide. Reads the client-side outcome the quiz stored in
   sessionStorage ({ kind, suggested } — no scores). The result itself is never
   sent anywhere; the guide form below sends only the adult's details and that guide. */
import { bySlug } from './collections.js';
import { count } from './count.js';
import { WAYS_ART, wayImg } from './ways-art.js';
import { settle } from './print-settle.js';

function readGuide() {
  try {
    const r = JSON.parse(sessionStorage.getItem('mte_result'));
    if (r && r.kind === 'single' && r.suggested.length === 1 && Object.hasOwn(bySlug, r.suggested[0])) return r.suggested[0];
  } catch {}
  return null; // direct visit, cleared storage, or every answer was "not sure"
}
const chosen = readGuide();

const reveal = document.getElementById('reveal');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const label = (k, v) => `<li><span class="kicker">${k}</span>${v}</li>`;

if (chosen) {
  const c = bySlug[chosen];
  reveal.className = 'reveal';
  reveal.style.setProperty('--c', `var(--${c.slug})`);
  reveal.style.setProperty('--w', WAYS_ART[c.slug].accent);
  reveal.innerHTML = `
    <div class="bloom" aria-hidden="true"></div>
    <figure class="reveal__art print" style="--r:-2.5deg">${wayImg(c.slug, { size: 'full', cls: 'print__img', sizes: '(min-width: 900px) 360px, min(72vw, 360px)', lazy: false })}</figure>
    <div>
      <p class="kicker">Your child’s guide</p>
      <h1><span class="uline">${esc(c.name)}</span></h1>
      <p class="reveal__lede">${esc(c.parent)} Share the Scripture and invitation below with your child. They can enjoy it with you or take it with them into their day.</p>
      <h2 class="reveal__guide">${esc(c.follow)}</h2>
      <ul class="reveal__acts">${label('Scripture', esc(c.ref))}${label('Invitation for kids', esc(c.invitation))}${label('Prayer', `“${esc(c.prayer)}”`)}</ul>
    </div>`;
  document.getElementById('guide-name').textContent = c.name;
} else {
  reveal.className = 'reveal';
  reveal.style.display = 'block';
  reveal.innerHTML = `
    <h1 class="reveal__multi-h">Answer a few questions first.</h1>
    <p class="reveal__lede">We need a few answers about your child before we can show you their guide. If you’re unsure about something, think of a time it might have happened and choose the closest answer.</p>
    <p style="margin-top:28px"><a class="btn" href="/made-to-encounter/quiz/?restart=1">Find your child’s guide</a></p>`;
  document.querySelector('.capture').hidden = true;
  document.querySelector('.disclaimer').hidden = true;
}

settle(reveal);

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
};
const form = document.getElementById('capture');
const send = document.getElementById('send');
const errs = { firstName: 'fn-err', surname: 'ln-err', email: 'em-err', form: 'form-err' };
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
  if (sending || !chosen) return; // double-click / double-Enter → one request
  clearErrs();

  const fd = new FormData(form);
  const body = {
    firstName: String(fd.get('firstName') || '').trim(),
    surname: String(fd.get('surname') || '').trim(),
    email: String(fd.get('email') || '').trim().toLowerCase(),
    guide: chosen,
    marketingConsent: fd.get('marketingConsent') === 'on',
    website: String(fd.get('website') || ''),
  };

  const bad = [];
  if (!body.firstName) bad.push('firstName');
  if (!body.surname) bad.push('surname');
  if (!EMAIL_RE.test(body.email)) bad.push('email');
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
}
