/* GA4 + Consent Mode v2: the baked head tag, and the build guard that fails
   the deploy when a public page is missing it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { findGaProblems } = require('../lib/ga-check.js');
const { gaHeadTags, GA_CONSENT_REGIONS, CONSENT_DEFAULT, CONSENT_DEFAULT_REGIONAL } = require('../lib/ga-consent.js');

const ID = 'G-TEST12345';
const tagged = `<head>${gaHeadTags(ID).join('\n')}</head>`;

function site(pages) {
  const dir = mkdtempSync(join(tmpdir(), 'ga-check-'));
  for (const [rel, html] of Object.entries(pages)) {
    mkdirSync(join(dir, rel, '..'), { recursive: true });
    writeFileSync(join(dir, rel), html);
  }
  return [dir, Object.keys(pages)];
}

/* Runs the inline tag with a fake localStorage and returns the dataLayer. */
function runInline(saved) {
  const inline = gaHeadTags(ID)[0].replace(/^<script>|<\/script>$/g, '');
  const window = {};
  const localStorage = { getItem: () => saved };
  new Function('window', 'localStorage', `var dataLayer; with (window) { ${inline} }`)(window, localStorage);
  return window.dataLayer.map(a => Array.from(a));
}

test('head tag: consent defaults, then saved choice, then config, then gtag.js', () => {
  const calls = runInline('granted');
  assert.deepEqual(calls.map(c => c[0] + ':' + (typeof c[1] === 'string' ? c[1] : 'date')),
    ['consent:default', 'consent:default', 'consent:update', 'js:date', 'config:G-TEST12345']);
  assert.deepEqual(calls[0][2], { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted' });
  assert.equal(calls[1][2].analytics_storage, 'denied');
  assert.equal(calls[1][2].ad_storage, 'denied');
  assert.deepEqual(calls[1][2].region, GA_CONSENT_REGIONS);
  assert.deepEqual(calls[2][2], { analytics_storage: 'granted' });
  assert.match(gaHeadTags(ID)[1], /^<script async src="https:\/\/www\.googletagmanager\.com\/gtag\/js\?id=G-TEST12345"><\/script>$/);
});

test('head tag: no saved choice means no consent update', () => {
  assert.equal(runInline(null).filter(c => c[1] === 'update').length, 0);
  assert.deepEqual(runInline('denied').find(c => c[1] === 'update')[2], { analytics_storage: 'denied' });
});

test('regions: all of the EEA plus GB and CH', () => {
  assert.equal(GA_CONSENT_REGIONS.length, 32);
  for (const r of ['DE', 'FR', 'IE', 'NO', 'IS', 'LI', 'GB', 'CH']) assert.ok(GA_CONSENT_REGIONS.includes(r), r);
  assert.ok(!GA_CONSENT_REGIONS.includes('US'));
  assert.ok(!GA_CONSENT_REGIONS.includes('ZA'));
});

test('site-settings.js fallback uses the same region list', () => {
  const src = readFileSync(new URL('../site-settings.js', import.meta.url), 'utf8');
  const list = src.match(/var GA_CONSENT_REGIONS = \[([\s\S]*?)\];/)[1].match(/'([A-Z]{2})'/g).map(s => s.slice(1, 3));
  assert.deepEqual(list, GA_CONSENT_REGIONS);
});

test('guard: passes when every page has the tag', () => {
  const [dir, files] = site({ 'index.html': tagged, 'pack/x/index.html': tagged });
  assert.deepEqual(findGaProblems(dir, files, ID), []);
});

test('guard: names each page that is missing the tag', () => {
  const [dir, files] = site({ 'index.html': tagged, 'blog/kidmin/y/index.html': '<head></head>' });
  assert.deepEqual(findGaProblems(dir, files, ID), ['blog/kidmin/y/index.html is missing the GA4 tag (G-TEST12345)']);
});

test('guard: a different measurement ID counts as missing', () => {
  const [dir, files] = site({ 'index.html': tagged });
  assert.equal(findGaProblems(dir, files, 'G-OTHER9999').length, 1);
});

test('guard: fails when the site has no measurement ID set', () => {
  const [dir, files] = site({ 'index.html': tagged });
  assert.equal(findGaProblems(dir, files, '').length, 1);
});

test('guard: fails when the consent default block is missing', () => {
  const noDefaults = tagged.replace(CONSENT_DEFAULT, '');
  const noRegional = tagged.replace(CONSENT_DEFAULT_REGIONAL, '');
  const [dir, files] = site({ 'a.html': noDefaults, 'b.html': noRegional });
  assert.deepEqual(findGaProblems(dir, files, ID), [
    'a.html is missing the Consent Mode default block',
    'b.html is missing the Consent Mode default block'
  ]);
});

test('guard: fails when the old consent-gated tag is still there', () => {
  const old = `<script>try{if(localStorage.getItem('gk_consent_v1')==='granted'){var s=document.createElement('script');s.src='https://www.googletagmanager.com/gtag/js?id=${ID}';gtag('config','${ID}');}}catch(e){}</script>`;
  const [dir, files] = site({ 'index.html': old });
  assert.deepEqual(findGaProblems(dir, files, ID), ['index.html is missing the Consent Mode default block']);
});

test('guard: fails when consent defaults come after config', () => {
  const [defaults] = gaHeadTags(ID);
  const swapped = `<script>gtag('config','${ID}');</script>` + defaults + gaHeadTags(ID)[1];
  const [dir, files] = site({ 'index.html': swapped });
  assert.deepEqual(findGaProblems(dir, files, ID), ['index.html sets consent defaults after the GA4 config call']);
});

test('guard: skips Made to Encounter and docs pages', () => {
  const [dir, files] = site({ 'made-to-encounter/index.html': '<head></head>', 'docs/a.html': tagged });
  assert.deepEqual(findGaProblems(dir, files, ID), []);
});

test('guard: fails if Made to Encounter loads GA4 or Meta Pixel', () => {
  const [dir, files] = site({
    'made-to-encounter/index.html': tagged,
    'made-to-encounter/quiz/index.html': "<script>fbq('init','1');</script>"
  });
  assert.deepEqual(findGaProblems(dir, files, ID), [
    'made-to-encounter/index.html must not load GA4 or Meta Pixel',
    'made-to-encounter/quiz/index.html must not load GA4 or Meta Pixel'
  ]);
});
