/* ============================================================
   lib/ga-consent.js — the GA4 + Google Consent Mode v2 <head> tag that
   build.js bakes into every public page, and the exact strings
   lib/ga-check.js looks for to fail the build if it's missing.

   gtag.js loads on every page straight away. Consent defaults are set
   before the config call:
     - everywhere: ads denied, analytics granted
     - EEA, GB, CH: ads denied, analytics denied (until the visitor
       clicks Accept on the banner)
   A choice saved by the banner (localStorage gk_consent_v1 =
   'granted' | 'denied') is applied as a consent update before config,
   so a returning visitor's choice holds from the first hit.

   site-settings.js keeps a browser copy of GA_CONSENT_REGIONS for its
   fallback path; tests/ga-check.test.js checks the two lists match.
   ============================================================ */
'use strict';

const CONSENT_KEY = 'gk_consent_v1';

/* EEA = the 27 EU countries + Iceland, Liechtenstein, Norway; plus GB, CH. */
const GA_CONSENT_REGIONS = [
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE',
  'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE',
  'IS', 'LI', 'NO',
  'GB', 'CH'
];

const ADS_DENIED = "ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'";
const CONSENT_DEFAULT = `gtag('consent','default',{${ADS_DENIED},analytics_storage:'granted'});`;
const CONSENT_DEFAULT_REGIONAL =
  `gtag('consent','default',{${ADS_DENIED},analytics_storage:'denied',region:[${GA_CONSENT_REGIONS.map(r => `'${r}'`).join(',')}]});`;

function gaLoaderUrl(id) {
  return 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(id);
}

/* The two <script> tags for the managed <head> block. The inline one runs
   first (consent defaults, saved choice, config); gtag.js then processes
   the queued dataLayer in that order. window.__gkGA4 tells
   site-settings.js not to load GA a second time. */
function gaHeadTags(id) {
  const inline =
    'window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;' +
    CONSENT_DEFAULT +
    CONSENT_DEFAULT_REGIONAL +
    `try{var c=localStorage.getItem('${CONSENT_KEY}');if(c==='granted'||c==='denied')gtag('consent','update',{analytics_storage:c});}catch(e){}` +
    `window.__gkGA4=true;gtag('js',new Date());gtag('config','${id}');`;
  return [
    `<script>${inline}</script>`,
    `<script async src="${gaLoaderUrl(id)}"></script>`
  ];
}

module.exports = {
  CONSENT_KEY,
  GA_CONSENT_REGIONS,
  CONSENT_DEFAULT,
  CONSENT_DEFAULT_REGIONAL,
  gaLoaderUrl,
  gaHeadTags
};
