/* The build guard that fails the deploy when a public page has no GA4 tag. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { findGaProblems, gaSnippetFor } = require('../lib/ga-check.js');

const ID = 'G-TEST12345';
const tagged = `<head><script>s.src='https://www.${gaSnippetFor(ID)}';</script></head>`;

function site(pages) {
  const dir = mkdtempSync(join(tmpdir(), 'ga-check-'));
  for (const [rel, html] of Object.entries(pages)) {
    mkdirSync(join(dir, rel, '..'), { recursive: true });
    writeFileSync(join(dir, rel), html);
  }
  return [dir, Object.keys(pages)];
}

test('passes when every page has the tag', () => {
  const [dir, files] = site({ 'index.html': tagged, 'pack/x/index.html': tagged });
  assert.deepEqual(findGaProblems(dir, files, ID), []);
});

test('names each page that is missing the tag', () => {
  const [dir, files] = site({ 'index.html': tagged, 'blog/kidmin/y/index.html': '<head></head>' });
  assert.deepEqual(findGaProblems(dir, files, ID), ['blog/kidmin/y/index.html is missing the GA4 tag (G-TEST12345)']);
});

test('a different measurement ID counts as missing', () => {
  const [dir, files] = site({ 'index.html': tagged });
  assert.equal(findGaProblems(dir, files, 'G-OTHER9999').length, 1);
});

test('fails when the site has no measurement ID set', () => {
  const [dir, files] = site({ 'index.html': tagged });
  assert.equal(findGaProblems(dir, files, '').length, 1);
});

test('skips Made to Encounter and docs pages', () => {
  const [dir, files] = site({ 'made-to-encounter/index.html': '<head></head>', 'docs/a.html': '' });
  assert.deepEqual(findGaProblems(dir, files, ID), []);
});
