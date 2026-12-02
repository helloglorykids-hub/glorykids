/* ============================================================
   lib/ga-check.js — build guard: every public page must carry the GA4 tag.

   build.js bakes the GA4 snippet (consent-gated: it only loads gtag once
   the visitor has accepted cookies) into each page's managed <head> block,
   using site/config.ga4MeasurementId from Firestore. If that field is ever
   cleared, or a page loses its managed block, the site keeps deploying
   with no tracking and nobody notices. build.js calls this after every
   page (including the generated lesson/blog/pack pages) is written, and
   fails the build if anything is missing.

   Pages left out on purpose:
     - admin*.html            private, never tracked (listHtmlFiles skips them)
     - made-to-encounter/     decided: first-party counter only, no GA4
     - docs/                  private working docs, gitignored, not deployed
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');

const GA_EXCLUDED = /^(made-to-encounter|docs)\//;

function gaSnippetFor(id) {
  return 'googletagmanager.com/gtag/js?id=' + encodeURIComponent(id);
}

/* Returns a list of problems (empty = all good).
   dir   — project root; files — HTML paths relative to it; id — GA4 ID. */
function findGaProblems(dir, files, id) {
  if (!id) return ['site/config has no ga4MeasurementId, so no page has the GA4 tag'];
  const needle = gaSnippetFor(id);
  return files
    .filter(f => !GA_EXCLUDED.test(f))
    .filter(f => !fs.readFileSync(path.join(dir, f), 'utf8').includes(needle))
    .map(f => `${f} is missing the GA4 tag (${id})`);
}

module.exports = { findGaProblems, gaSnippetFor, GA_EXCLUDED };
