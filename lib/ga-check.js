/* ============================================================
   lib/ga-check.js — build guard: every public page must carry the GA4 tag
   and the Consent Mode v2 defaults that come before it, and load the Meta
   Pixel exactly once with its region/consent rule.

   build.js bakes the tag (lib/ga-consent.js) into each page's managed
   <head> block, using site/config.ga4MeasurementId from Firestore. If that
   field is ever cleared, a page loses its managed block, or the consent
   defaults go missing, the site would keep deploying with broken tracking
   (or tracking EEA/UK/Swiss visitors without consent) and nobody would
   notice. build.js calls this after every page (including the generated
   lesson/blog/pack pages) is written, and fails the build if anything is
   wrong.

   Pages left out on purpose:
     - admin*.html            private, never tracked (listHtmlFiles skips them)
     - made-to-encounter/     decided: first-party counter only, so these
                              must NOT load GA4 or Meta Pixel (checked)
     - docs/                  private working docs, gitignored, not deployed
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const { CONSENT_DEFAULT, CONSENT_DEFAULT_REGIONAL, gaLoaderUrl } = require('./ga-consent.js');
const { PIXEL_LOADER, PIXEL_REVOKE, pixelInit } = require('./meta-pixel.js');

const GA_EXCLUDED = /^(made-to-encounter|docs)\//;
const NO_TRACKING = /^made-to-encounter\//;

/* Returns a list of problems (empty = all good).
   dir   — project root; files — HTML paths relative to it; id — GA4 ID. */
function findGaProblems(dir, files, id) {
  if (!id) return ['site/config has no ga4MeasurementId, so no page has the GA4 tag'];
  const loader = gaLoaderUrl(id);
  const problems = [];
  for (const f of files) {
    const html = fs.readFileSync(path.join(dir, f), 'utf8');
    if (GA_EXCLUDED.test(f)) {
      if (NO_TRACKING.test(f) && /googletagmanager\.com\/gtag|fbq\(|connect\.facebook\.net/.test(html)) {
        problems.push(`${f} must not load GA4 or Meta Pixel`);
      }
      continue;
    }
    if (!html.includes(loader)) { problems.push(`${f} is missing the GA4 tag (${id})`); continue; }
    if (!html.includes(CONSENT_DEFAULT) || !html.includes(CONSENT_DEFAULT_REGIONAL)) {
      problems.push(`${f} is missing the Consent Mode default block`);
    } else if (html.indexOf(CONSENT_DEFAULT_REGIONAL) > html.indexOf(`gtag('config','${id}')`)) {
      problems.push(`${f} sets consent defaults after the GA4 config call`);
    }
  }
  return problems;
}

/* Meta Pixel: every public page must load it exactly once (one base-code
   loader, one init — a leftover raw snippet in Site Settings → head code
   would make two), through the baked region/consent tag. Same exclusions
   as GA; Made to Encounter is covered by findGaProblems' no-tracking rule. */
function countOf(html, re) { return (html.match(re) || []).length; }

function findPixelProblems(dir, files, pixelId) {
  if (!pixelId) return ['site/config has no metaPixelId (Site Settings → Tracking → Meta Pixel ID), so no page has the Meta Pixel'];
  const problems = [];
  for (const f of files) {
    if (GA_EXCLUDED.test(f)) continue;
    const html = fs.readFileSync(path.join(dir, f), 'utf8');
    const inits = countOf(html, /fbq\(\s*['"]init['"]/g);
    const loaders = countOf(html, /connect\.facebook\.net\/en_US\/fbevents\.js/g);
    if (inits === 0) { problems.push(`${f} is missing the Meta Pixel`); continue; }
    if (inits > 1 || loaders > 1) {
      problems.push(`${f} loads the Meta Pixel more than once (${inits} init, ${loaders} loader) — remove the raw snippet from Site Settings → head code`);
      continue;
    }
    if (!html.includes(pixelInit(pixelId))) problems.push(`${f} initialises a different Meta Pixel ID (expected ${pixelId})`);
    else if (!html.includes(PIXEL_REVOKE) || html.indexOf(PIXEL_REVOKE) > html.indexOf(pixelInit(pixelId))) {
      problems.push(`${f} is missing the Meta Pixel consent rule before init`);
    }
    if (loaders === 0) problems.push(`${f} has a Meta Pixel init but no loader (${PIXEL_LOADER})`);
  }
  return problems;
}

module.exports = { findGaProblems, findPixelProblems, GA_EXCLUDED, NO_TRACKING };
