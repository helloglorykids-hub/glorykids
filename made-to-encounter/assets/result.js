/* Result view. Reads the client-side outcome the quiz stored in sessionStorage
   ({ kind, suggested } — no scores). Nothing here is sent anywhere. */
import { COLLECTIONS, bySlug, shortName } from './collections.js';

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
  reveal.innerHTML = `
    <div class="bloom" aria-hidden="true"></div>
    <div class="reveal__art pin" aria-hidden="true"><div class="ph" style="--c:var(--${c.slug})">Art needed<br>${esc(shortName(c))} character</div></div>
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
      ${list.map(c => `<article class="multi__item" style="--c:var(--${c.slug})">
        <h2>${esc(c.name)}</h2><p class="hint">${esc(c.sense)} · ${esc(c.ref)}</p>${acts(c, '')}</article>`).join('')}
    </div>`;
}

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
anyList.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { chosen = b.dataset.slug; paint(); } });
paint();

/* Phase 1: no network. Phase 3 wires the real submit. */
document.getElementById('capture').addEventListener('submit', e => {
  e.preventDefault();
  location.href = new URL('../thank-you/', location.href).href;
});
