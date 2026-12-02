/* ============================================================
   visitor-country.js — Netlify Edge Function

   Sets a first-party cookie gk_country=<ISO code> (e.g. "US", "DE") on
   page responses, from Netlify's own geo lookup. The baked Meta Pixel tag
   (lib/meta-pixel.js) reads it to decide whether the visitor is in the
   EEA, UK or Switzerland, where the Pixel stays revoked until Accept.

   GA4 doesn't need this (Google Consent Mode applies regions itself);
   Meta Pixel has no region feature, so the page needs the country.

   The Set-Cookie arrives on the HTML response itself, so the cookie is
   already readable when the inline head script runs on the very first
   page view. No country (local dev, geo lookup failed) means no cookie,
   and the Pixel tag then treats the visitor as in a consent region.
   Not HttpOnly on purpose: the page script has to read it.
   ============================================================ */

export const COUNTRY_COOKIE = 'gk_country';

export function countryCookie(code) {
  if (typeof code !== 'string' || !/^[A-Z]{2}$/.test(code)) return null;
  return `${COUNTRY_COOKIE}=${code}; Path=/; Max-Age=86400; SameSite=Lax; Secure`;
}

export default async (request, context) => {
  const response = await context.next();
  try {
    const type = response.headers.get('content-type') || '';
    if (!type.includes('text/html')) return response;
    const cookie = countryCookie(context.geo && context.geo.country && context.geo.country.code);
    if (!cookie) return response;
    const out = new Response(response.body, response);
    out.headers.append('Set-Cookie', cookie);
    return out;
  } catch (e) {
    return response;
  }
};

export const config = {
  path: '/*',
  excludedPath: [
    '/api/*', '/.netlify/*', '/images/*', '/assets/*', '/made-to-encounter/assets/*',
    '/*.js', '/*.css', '/*.json', '/*.xml', '/*.txt',
    '/*.png', '/*.jpg', '/*.jpeg', '/*.webp', '/*.gif', '/*.svg', '/*.ico', '/*.woff2', '/*.pdf'
  ]
};
