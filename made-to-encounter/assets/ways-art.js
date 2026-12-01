/* The six "way" illustrations — the ONE place that knows their files, alt text
   and accent. Hand-inked line art with a crayon wash on #FEF3E1 paper: use as
   supplied (no filters, frames, overlays or recolouring).

   src    1254×1254 WebP — hero, single result, thank-you (never shown wider than 627 CSS px)
   src640  640×640  WebP — cards and thumbnails
   accent  the way's wash colour (CSS token in mte.css; hex lives only there)

   The landing page is static HTML for first paint; tests/made-to-encounter/
   ways-art.test.js checks its <img> tags against this registry.
   PNG masters (guide covers) live privately in docs/art-source/. */

const DIR = '/made-to-encounter/art';

const ALT = {
  dreamer: 'A child asleep in bed while other children climb a long ladder into a starry sky.',
  listener: 'A child with a hand cupped to one ear, listening as a ribbon of sound and music notes curls down from above.',
  feeler: 'A child sitting cross-legged with eyes closed, holding a warm coral heart in both hands.',
  knower: 'A child reading a big open book while golden light rises from its pages.',
  wonderer: 'A small child with open arms looking up through a gap in the clouds at the sky.',
  explorer: 'A child with a backpack following footprints toward a door standing slightly open, with warm light shining through.',
};

export const WAYS_ART = Object.fromEntries(Object.entries(ALT).map(([slug, alt]) => [slug, {
  src: `${DIR}/way-${slug}.webp`,
  src640: `${DIR}/way-${slug}-640.webp`,
  og: `${DIR}/og/og-${slug}.jpg`,
  alt,
  accent: `var(--${slug}-wash)`,
}]));

export const FALLBACK_WAY = 'dreamer';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** <img> for a way. size 'full' offers both files (browser picks by `sizes`); 'card' uses the 640 file only. */
export function wayImg(slug, { size = 'card', sizes = '320px', cls = '', lazy = true } = {}) {
  const a = WAYS_ART[slug];
  const src = size === 'full'
    ? `src="${a.src}" srcset="${a.src640} 640w, ${a.src} 1254w" sizes="${esc(sizes)}" width="1254" height="1254"`
    : `src="${a.src640}" width="640" height="640"`;
  return `<img class="${esc(cls)}" ${src} alt="${esc(a.alt)}"${lazy ? ' loading="lazy"' : ''} decoding="async" />`;
}
