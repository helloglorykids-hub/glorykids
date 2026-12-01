/* Thank-you page. The requested way comes from the link fragment (#guide=dreamer),
   which browsers never send to the server or to analytics. With no fragment
   (e.g. a direct visit), the family picks a way here. */
import { COLLECTIONS, shortName } from './collections.js';
import { getGuideUrl, guideFromHash } from './guides.js';
import { count } from './count.js';

const dl = document.getElementById('dl');
const hint = document.getElementById('dl-hint');
const any = document.getElementById('ty-any');
const list = document.getElementById('ty-any-list');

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
count('thank_you_view');
