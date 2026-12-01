/* The six way illustrations: one registry, files present at the right sizes,
   and the static pages agree with the registry (alt text, hero priority). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WAYS_ART, FALLBACK_WAY, wayImg } from '../../made-to-encounter/assets/ways-art.js';
import { COLLECTIONS } from '../../made-to-encounter/assets/collections.js';

const ROOT = new URL('../../', import.meta.url);
const file = p => readFileSync(new URL('.' + p, ROOT));
const html = p => readFileSync(new URL(p, ROOT), 'utf8');

function webpSize(b) {
  const chunk = b.toString('ascii', 12, 16);
  if (chunk === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (chunk === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  if (chunk === 'VP8L') { const v = b.readUInt32LE(21); return [1 + (v & 0x3fff), 1 + ((v >> 14) & 0x3fff)]; }
  throw new Error('unknown webp chunk ' + chunk);
}
function jpegSize(b) {
  for (let i = 2; i < b.length;) {
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xc2) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + b.readUInt16BE(i + 2);
  }
  throw new Error('no SOF');
}

test('registry covers exactly the six ways', () => {
  assert.deepEqual(Object.keys(WAYS_ART).sort(), COLLECTIONS.map(c => c.slug).sort());
  assert.ok(WAYS_ART[FALLBACK_WAY]);
});

test('files exist at the supplied sizes; OG cards are 1200x630', () => {
  for (const [slug, a] of Object.entries(WAYS_ART)) {
    assert.deepEqual(webpSize(file(a.src)), [1254, 1254], slug);
    assert.deepEqual(webpSize(file(a.src640)), [640, 640], slug);
    assert.deepEqual(jpegSize(file(a.og)), [1200, 630], slug);
    assert.match(a.accent, new RegExp(`^var\\(--${slug}-wash\\)$`));
  }
});

test('every way token is defined in mte.css', () => {
  const css = html('made-to-encounter/assets/mte.css');
  for (const slug of Object.keys(WAYS_ART)) assert.match(css, new RegExp(`--${slug}-wash:\\s*#[0-9A-F]{6};`));
  assert.match(css, /--print:\s*#FEF3E1;/);
});

test('static pages use the registry alt text for every way image', () => {
  for (const page of ['made-to-encounter/index.html', 'made-to-encounter/thank-you/index.html']) {
    const imgs = [...html(page).matchAll(/<img\b[^>]*way-([a-z]+)(?:-640)?\.webp[^>]*>/g)];
    assert.ok(imgs.length, page);
    for (const [tag, slug] of imgs) assert.ok(tag.includes(`alt="${WAYS_ART[slug].alt}"`), `${page}: ${slug}`);
  }
});

test('landing: Dreamer hero is the only priority image; cards are lazy 640s', () => {
  const page = html('made-to-encounter/index.html');
  const imgs = [...page.matchAll(/<img\b[^>]*way-[^>]*>/g)].map(m => m[0]);
  const priority = imgs.filter(t => t.includes('fetchpriority="high"'));
  assert.equal(priority.length, 1);
  assert.match(priority[0], /way-dreamer\.webp/);
  const cards = imgs.filter(t => t.includes('coll__art'));
  assert.equal(cards.length, 6);
  for (const t of cards) { assert.match(t, /-640\.webp"/); assert.match(t, /loading="lazy"/); assert.match(t, /width="640" height="640"/); }
});

test('wayImg escapes and sizes correctly', () => {
  assert.match(wayImg('knower'), /src="\/made-to-encounter\/art\/way-knower-640\.webp" width="640" height="640"/);
  assert.match(wayImg('knower', { size: 'full', sizes: '300px', lazy: false }), /srcset="[^"]+640w, [^"]+1254w" sizes="300px" width="1254"/);
});
