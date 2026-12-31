/* GET /api/member-file
   Header: Authorization: Bearer <Firebase ID token>

   Members-only lesson / curriculum downloads. Verifies the signed-in user,
   confirms the file belongs to a published item, returns one-hour signed
   Storage URL(s) as JSON (url downloads; open shows a PDF in a tab). The client opens them.

   Lessons:
     ?post=<postId>            → { files: [{ name, url, open }] }   (whole pack)
     ?post=<postId>&f=<i>      → { url, name, open }               (one file)
     (isFreeLesson or freeWithAccount: any signed-in user; others: active member)
     Members also get the lesson's memberFiles (coloring page, crafts), numbered
     after its free files.
     ?post=<postId>&extra=1    → only the memberFiles (active member)
   Curriculum (always members-only):
     ?curriculum=<id>                    → pack files, or all week files
     ?curriculum=<id>&week=<n>           → that week's files
     ?curriculum=<id>&week=<n>&f=<i>     → one file
*/
'use strict';
const { admin, db, bucket, configured, FieldValue } = require('./_lib/firebase');
const { json, text } = require('./_lib/http');
const { resolveMembership } = require('./_lib/membership');

const ONE_HOUR = 60 * 60 * 1000;
const clean = s => String(s || 'download').replace(/[^\w.\- ]/g, '').trim() || 'download';

function guessExt(path) {
  const m = /\.([a-z0-9]{2,5})(?:\?|$)/i.exec(path || '');
  return m ? '.' + m[1].toLowerCase() : '';
}

exports.handler = async (event) => {
  if (!configured || !db || !bucket) return text(503, 'Downloads are temporarily unavailable.');

  const q = event.queryStringParameters || {};
  const authz = event.headers.authorization || event.headers.Authorization || '';
  const idToken = authz.replace(/^Bearer\s+/i, '');
  if (!idToken) return json(401, { error: 'Please sign in.' });

  let uid, email;
  try {
    const decoded = await admin.auth().verifyIdToken(idToken);
    uid = decoded.uid;
    email = (decoded.email || '').toLowerCase();
  } catch (e) {
    return json(401, { error: 'Your session expired — please sign in again.' });
  }

  const userSnap = await db.collection('users').doc(uid).get();
  const userRec = userSnap.exists ? userSnap.data() : null;
  const membership = await resolveMembership(db, uid, email, userRec);

  // ── Resolve the target: a lesson pack, or curriculum files ──────────
  let title, files, needsMembership = true, offset = 0;

  if (q.curriculum) {
    const cSnap = await db.collection('curriculum').doc(String(q.curriculum)).get();
    if (!cSnap.exists) return json(404, { error: 'Curriculum not found.' });
    const c = cSnap.data();
    if (!c.published || (c.publishAt && c.publishAt > Date.now())) {
      return json(403, { error: 'This curriculum isn’t available yet.' });
    }
    if (c.showInMembers === false) return json(403, { error: 'This curriculum isn’t part of the membership.' });
    title = c.title || 'curriculum';
    if (q.week != null) {
      const wk = (Array.isArray(c.weeks) ? c.weeks : [])[parseInt(q.week, 10)];
      if (!wk) return json(404, { error: 'Week not found.' });
      title = (c.title || 'curriculum') + ' - ' + (wk.title || ('Week ' + (parseInt(q.week, 10) + 1)));
      files = Array.isArray(wk.files) ? wk.files.filter(f => f && f.path) : [];
    } else if (Array.isArray(c.weeks) && c.weeks.length) {
      files = c.weeks.flatMap((w, wi) => (Array.isArray(w.files) ? w.files : [])
        .filter(f => f && f.path)
        .map(f => ({ path: f.path, name: f.name || ((w.title || ('Week ' + (wi + 1))) + guessExt(f.path)) })));
    } else {
      files = Array.isArray(c.files) ? c.files.filter(f => f && f.path) : [];
    }
  } else if (q.post) {
    const postSnap = await db.collection('posts').doc(String(q.post)).get();
    if (!postSnap.exists) return json(404, { error: 'Lesson not found.' });
    const post = postSnap.data();
    if (!post.published) return json(403, { error: 'This lesson isn’t published.' });
    title = post.title || 'lesson';
    files = Array.isArray(post.files) ? post.files.filter(f => f && f.path) : [];
    needsMembership = !(post.isFreeLesson || post.freeWithAccount); // free 10 + free-with-signup 25 → any signed-in user
    // Coloring pages and crafts belong to members, even on a free lesson.
    const extras = Array.isArray(post.memberFiles) ? post.memberFiles.filter(f => f && f.path) : [];
    if (q.extra || (q.f != null && parseInt(q.f, 10) >= files.length && extras.length)) needsMembership = true;
    if (q.extra) { offset = files.length; files = extras; }
    else if (membership.active) files = files.concat(extras);
  } else {
    return json(400, { error: 'Nothing requested.' });
  }

  if (needsMembership && !membership.active) {
    return json(403, { error: 'This download is included with Glory Kids Membership.', needsMembership: true });
  }
  if (!files || !files.length) return json(404, { error: 'No files attached.' });

  const signOne = async (file, i) => {
    const filename = file.name || (clean(title) + '-' + (i + 1) + guessExt(file.path));
    const link = (how, x) => bucket.file(file.path).getSignedUrl({
      action: 'read', expires: Date.now() + ONE_HOUR,
      responseDisposition: `${how}; filename="${clean(filename)}"`, ...x
    }).then(r => r[0]);
    const out = { name: filename, url: await link('attachment') };
    // PDFs also get a link that opens in a tab, for when a browser blocks or hides the download.
    if (guessExt(file.path) === '.pdf') out.open = await link('inline', { responseType: 'application/pdf' });
    return out;
  };

  // What this member has downloaded: ticks in their area, the monthly count, and
  // the download list in the Admin Panel. Never blocks the download itself.
  const key = q.post ? 'p_' + q.post : 'c_' + q.curriculum + (q.week != null ? '_w' + parseInt(q.week, 10) : '');
  const record = async (indexes) => {
    const ticks = {}; indexes.forEach(i => { ticks[i] = true; });
    try {
      await Promise.all([
        db.collection('memberState').doc(uid).set({ progress: { [key]: { files: ticks } }, downloads: { [new Date().toISOString().slice(0, 7)]: FieldValue.increment(indexes.length) } }, { merge: true }),
        db.collection('memberDownloads').add({ uid, email, key, title, files: indexes.length, downloadedAt: Date.now() })
      ]);
    } catch (e) { console.error('download not recorded', e && e.message); }
  };

  if (q.f != null) {
    const i = Math.max(0, Math.min(files.length - 1, parseInt(q.f, 10) || 0));
    const one = await signOne(files[i], i);
    await record([i + offset]);
    return json(200, one);
  }
  const signed = await Promise.all(files.map(signOne));
  await record(files.map((f, i) => i + offset));
  return json(200, { files: signed });
};
