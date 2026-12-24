/* GET /api/post-exists?slug=<slug>
   { exists: true } when a post with that slug is published and its
   publishAt (if any) has passed. Used by the new-post-status edge function
   so a post published in the admin panel is served with a 200 before the
   next site rebuild bakes it (the netlify.toml slug fallbacks answer 404
   for anything not baked yet). */
'use strict';
const { db } = require('./_lib/firebase');

const reply = (exists) => ({
  statusCode: 200,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60' },
  body: JSON.stringify({ exists })
});

exports.handler = async (event) => {
  const slug = String((event.queryStringParameters || {}).slug || '').trim().slice(0, 200);
  if (!slug || !/^[a-z0-9-]+$/.test(slug) || !db) return reply(false);
  try {
    const snap = await db.collection('posts').where('slug', '==', slug).limit(3).get();
    const now = Date.now();
    const live = snap.docs.some(d => {
      const p = d.data();
      return p.published === true && (!p.publishAt || Number(p.publishAt) <= now);
    });
    return reply(live);
  } catch (e) {
    return reply(false);
  }
};
