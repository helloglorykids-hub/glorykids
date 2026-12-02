/* Meta Pixel: the baked region/consent tag, the build guard that requires
   exactly one Pixel per page, and the edge function that sets gk_country. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import edge, { countryCookie, config as edgeConfig } from '../netlify/edge-functions/visitor-country.js';

const require = createRequire(import.meta.url);
const { pixelHeadTag } = require('../lib/meta-pixel.js');
const { findPixelProblems } = require('../lib/ga-check.js');
const { gaHeadTags } = require('../lib/ga-consent.js');

const PID = '1155899703565548';
const RAW_HEAD_CODE = readFileSync(new URL('./fixtures/raw-meta-pixel.txt', import.meta.url), 'utf8');

/* Runs the baked tag with a fake page and returns the fbq calls in order. */
function runTag({ country, saved }) {
  const calls = [];
  const fbq = (...a) => calls.push(a.slice(0, 2).join(':'));
  const window = { fbq };
  const document = {
    cookie: country ? `a=1; gk_country=${country}` : 'a=1',
    createElement: () => ({}),
    getElementsByTagName: () => [{ parentNode: { insertBefore() {} } }]
  };
  const localStorage = { getItem: () => saved ?? null };
  const inline = pixelHeadTag(PID).replace(/^<script>|<\/script>$/g, '');
  new Function('window', 'document', 'localStorage', 'fbq', inline)(window, document, localStorage, fbq);
  return { calls, flagged: window.__gkPixel === true };
}

test('tag: fires straight away outside the EEA, UK and Switzerland', () => {
  for (const country of ['US', 'ZA', 'AU', 'BR']) {
    assert.deepEqual(runTag({ country }).calls, [`init:${PID}`, 'track:PageView'], country);
  }
});

test('tag: revokes before init inside the EEA, UK and Switzerland', () => {
  for (const country of ['DE', 'FR', 'IE', 'NO', 'GB', 'CH']) {
    assert.deepEqual(runTag({ country }).calls, ['consent:revoke', `init:${PID}`, 'track:PageView'], country);
  }
});

test('tag: no country cookie is treated as a consent region', () => {
  assert.equal(runTag({}).calls[0], 'consent:revoke');
});

test('tag: a saved choice wins everywhere, like GA', () => {
  assert.equal(runTag({ country: 'DE', saved: 'granted' }).calls[0], `init:${PID}`);
  assert.equal(runTag({ country: 'US', saved: 'denied' }).calls[0], 'consent:revoke');
});

test('tag: marks the page so site-settings.js does not load a second Pixel', () => {
  assert.equal(runTag({ country: 'US' }).flagged, true);
});

function site(pages) {
  const dir = mkdtempSync(join(tmpdir(), 'pixel-check-'));
  for (const [rel, html] of Object.entries(pages)) {
    mkdirSync(join(dir, rel, '..'), { recursive: true });
    writeFileSync(join(dir, rel), html);
  }
  return [dir, Object.keys(pages)];
}
const page = extra => `<head>${gaHeadTags('G-TEST12345').join('')}${pixelHeadTag(PID)}${extra || ''}</head>`;

test('guard: passes with exactly one baked Pixel per page', () => {
  const [dir, files] = site({ 'index.html': page(), 'blog/kidmin/x/index.html': page() });
  assert.deepEqual(findPixelProblems(dir, files, PID), []);
});

test('guard: fails when the raw head-code snippet is still there (duplicate init)', () => {
  const [dir, files] = site({ 'index.html': page(RAW_HEAD_CODE) });
  const [problem] = findPixelProblems(dir, files, PID);
  assert.match(problem, /^index\.html loads the Meta Pixel more than once \(2 init, 2 loader\)/);
  assert.match(problem, /remove the raw snippet from Site Settings → head code/);
});

test('guard: the raw snippet alone is not accepted as the Pixel', () => {
  const [dir, files] = site({ 'index.html': `<head>${RAW_HEAD_CODE}</head>` });
  assert.deepEqual(findPixelProblems(dir, files, PID), [`index.html initialises a different Meta Pixel ID (expected ${PID})`]);
  assert.match(findPixelProblems(dir, files, '')[0], /no metaPixelId/);
});

test('guard: fails when a page has no Pixel or the wrong ID', () => {
  const [dir, files] = site({ 'a.html': '<head></head>', 'b.html': `<head>${pixelHeadTag('999')}</head>` });
  assert.deepEqual(findPixelProblems(dir, files, PID), [
    'a.html is missing the Meta Pixel',
    `b.html initialises a different Meta Pixel ID (expected ${PID})`
  ]);
});

test('guard: skips Made to Encounter and docs', () => {
  const [dir, files] = site({ 'made-to-encounter/index.html': '<head></head>', 'docs/x.html': '' });
  assert.deepEqual(findPixelProblems(dir, files, PID), []);
});

test('edge: sets gk_country on HTML responses only', async () => {
  const run = async (type, code) => {
    const res = await edge(new Request('https://www.glorykidsministry.com/'), {
      geo: code === undefined ? {} : { country: { code } },
      next: async () => new Response('x', { headers: { 'content-type': type } })
    });
    return res.headers.get('set-cookie');
  };
  assert.equal(await run('text/html; charset=utf-8', 'DE'), 'gk_country=DE; Path=/; Max-Age=86400; SameSite=Lax; Secure');
  assert.equal(await run('application/javascript', 'DE'), null);
  assert.equal(await run('text/html', undefined), null);
  assert.equal(countryCookie('de'), null);
  assert.equal(countryCookie('DE;x=1'), null);
  assert.ok(edgeConfig.excludedPath.includes('/api/*'));
});
