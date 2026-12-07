/* ============================================================
   lib/meta-pixel.js — the Meta Pixel <head> tag that build.js bakes into
   every public page, following the same region rule as GA4
   (lib/ga-consent.js):

     - outside the EEA, UK and Switzerland: fires straight away
     - inside them: fbq('consent','revoke') until the visitor clicks Accept
     - a saved banner choice (localStorage gk_consent_v1) wins everywhere:
       'granted' fires, 'denied' revokes — same as GA's consent update

   The visitor's country comes from the gk_country cookie set by
   netlify/edge-functions/visitor-country.js. No cookie (local dev, geo
   lookup failed) is treated as inside a consent region, the safe side.

   The banner (site-settings.js) calls fbq('consent','grant') on Accept
   and fbq('consent','revoke') on Decline. window.__gkPixel stops
   site-settings.js loading the Pixel a second time.
   No <noscript> image: it can't check region or consent.
   ============================================================ */
'use strict';

const { CONSENT_KEY, GA_CONSENT_REGIONS } = require('./ga-consent.js');

const PIXEL_LOADER = 'https://connect.facebook.net/en_US/fbevents.js';
const PIXEL_REVOKE = "fbq('consent','revoke');";

/* Standard Meta base code (unchanged), minified. */
const BASE_CODE =
  "!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};" +
  "if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;" +
  `s=b.getElementsByTagName(e)[0];var g=function(){s.parentNode.insertBefore(t,s)};` +
  "if(b.readyState==='complete')setTimeout(g,1);else f.addEventListener('load',function(){setTimeout(g,1)})}" +
  `(window,document,'script','${PIXEL_LOADER}');`;

function pixelInit(id) {
  return `fbq('init','${id}');`;
}

function pixelHeadTag(id) {
  const regions = JSON.stringify(GA_CONSENT_REGIONS).replace(/"/g, "'");
  const inline =
    'try{(function(){' +
    `var m=document.cookie.match(/(?:^|;\\s*)gk_country=([A-Z]{2})/);` +
    `var inRegion=!m||${regions}.indexOf(m[1])>-1;` +
    `var c=null;try{c=localStorage.getItem('${CONSENT_KEY}');}catch(e){}` +
    'window.__gkPixel=true;' +
    BASE_CODE +
    `if(c==='denied'||(inRegion&&c!=='granted'))${PIXEL_REVOKE}` +
    pixelInit(id) +
    "fbq('track','PageView');" +
    '})();}catch(e){}';
  return `<script>${inline}</script>`;
}

module.exports = { PIXEL_LOADER, PIXEL_REVOKE, pixelInit, pixelHeadTag };
