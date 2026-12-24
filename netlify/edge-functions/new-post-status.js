/* ============================================================
   new-post-status.js — Netlify Edge Function

   Posts published in the admin panel live in Firestore straight away, but
   their static page only exists after the next build. Until then the
   netlify.toml fallbacks serve blog-post.html (which renders the post in
   the browser) with a 404 status, so Google won't index it.

   This runs on lesson/blog URLs: when the normal response is a 404 and
   /api/post-exists confirms a published post with that slug, it returns
   the same page with a 200 (and without the template's noindex header).
   Unknown slugs keep their real 404. Fails open: any error = untouched.
   ============================================================ */

export default async (request, context) => {
  const res = await context.next();
  if (res.status !== 404) return res;
  try {
    const url = new URL(request.url);
    const parts = url.pathname.split('/').filter(Boolean);
    const slug = parts[parts.length - 1] || '';
    if (!/^[a-z0-9-]+$/.test(slug)) return res;
    const check = await fetch(new URL('/.netlify/functions/post-exists?slug=' + encodeURIComponent(slug), url.origin));
    const data = await check.json();
    if (!data || data.exists !== true) return res;
    const headers = new Headers(res.headers);
    headers.delete('x-robots-tag');
    headers.set('cache-control', 'public, max-age=0, must-revalidate');
    return new Response(res.body, { status: 200, headers });
  } catch (e) {
    return res;
  }
};

export const config = {
  path: ['/free-bible-lessons/*', '/blog/*'],
  excludedPath: ['/*.js', '/*.css', '/*.json', '/*.png', '/*.jpg', '/*.jpeg', '/*.webp', '/*.svg', '/*.pdf']
};
