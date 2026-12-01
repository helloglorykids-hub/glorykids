/* Guide delivery — the one place that knows where each free guide PDF lives.

   @typedef {'dreamer'|'listener'|'feeler'|'knower'|'wonderer'|'explorer'} WaySlug
   @typedef {(slug: WaySlug) => string | null} GetGuideUrl
     Returns the PDF URL for a way, or null while that guide isn't published.

   To publish a guide: put the PDF at /made-to-encounter/guides/<slug>.pdf and
   set its entry below to true. Free guides, so plain public files are fine. */
import { bySlug } from './collections.js';

const PUBLISHED = {
  dreamer: false, listener: false, feeler: false, knower: false, wonderer: false, explorer: false,
};

/** @type {GetGuideUrl} */
export function getGuideUrl(slug) {
  if (!Object.hasOwn(bySlug, slug) || !PUBLISHED[slug]) return null;
  return `/made-to-encounter/guides/${slug}.pdf`;
}

/** Reads the way slug from the link fragment (#guide=dreamer). Fragments never reach the server or analytics. */
export function guideFromHash(hash = location.hash) {
  const slug = new URLSearchParams(hash.replace(/^#/, '')).get('guide');
  return slug && Object.hasOwn(bySlug, slug) ? slug : null;
}
