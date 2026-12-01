/* Thank-you page. The requested way comes from the link fragment (#guide=dreamer),
   which browsers never send to the server or to analytics. With no fragment
   (e.g. a direct visit), the family picks a way here. */
import { COLLECTIONS, bySlug, shortName } from './collections.js';
import { getGuideUrl, guideFromHash } from './guides.js';
import { count } from './count.js';
import { WAYS_ART, FALLBACK_WAY } from './ways-art.js';
import { settle } from './print-settle.js';

const dl = document.getElementById('dl');
const hint = document.getElementById('dl-hint');
const any = document.getElementById('ty-any');
const list = document.getElementById('ty-any-list');
const img = document.getElementById('ty-img');
const guideLabel = document.getElementById('ty-guide');
const guideName = document.getElementById('ty-guide-name');

/* Hero art follows the way; Dreamer when there is none (the HTML default, so no swap or shift). */
function setArt(slug) {
  const a = WAYS_ART[slug || FALLBACK_WAY];
  img.srcset = `${a.src640} 640w, ${a.src} 1254w`;
  img.src = a.src;
  img.alt = a.alt;
  img.closest('.print').style.setProperty('--w', a.accent);
  guideLabel.hidden = !slug;
  if (slug) guideName.textContent = `${bySlug[slug].name} way`; // same label as the result page (D-05)
}

function setGuide(slug) {
  const url = slug ? getGuideUrl(slug) : null;
  if (url) {
    dl.href = url;
    dl.setAttribute('download', '');
    dl.removeAttribute('aria-disabled');
    hint.hidden = true;
  } else {
    dl.href = '#';
    dl.removeAttribute('download');
    dl.setAttribute('aria-disabled', 'true');
    hint.hidden = false;
  }
  list.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.slug === slug)));
  setArt(slug);
}

dl.addEventListener('click', e => { if (dl.getAttribute('aria-disabled') === 'true') e.preventDefault(); });

const fromLink = guideFromHash();
if (!fromLink) {
  any.hidden = false;
  list.innerHTML = COLLECTIONS.map(c =>
    `<li><button type="button" data-slug="${c.slug}" style="--c:var(--${c.slug})" aria-pressed="false">${shortName(c)}</button></li>`).join('');
  list.addEventListener('click', e => { const b = e.target.closest('button'); if (b) setGuide(b.dataset.slug); });
}
setGuide(fromLink);
settle();
count('thank_you_view');
