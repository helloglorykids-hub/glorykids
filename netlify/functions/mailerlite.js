/* POST /api/mailerlite — PUBLIC opt-in endpoint (browser forms).
   Body: { action, email, name?, lastName?, source?, redirect? }

   Public actions only (allowlist in _lib/mailerlite.js):
     'subscribe'     → newsletter group
     'free-lessons'  → "Free 10 Lessons" group (retired from the site's UI but
                       still wired — the group/automation exists in MailerLite)
     'waitlist'      → "Membership Waitlist" group
     'signup-nudge'  → "Signup Nudge" group; `redirect` (a same-site path)
                       becomes the `unlock_url` field
     'book-waitlist' → "Book and Journal Waitlist" group
   For 'free-lessons' / 'waitlist' / 'signup-nudge' the response includes
   { already: bool } — true when the email was ALREADY in that group.

   Security: the group and fields come from the server-side allowlist only.
   Browser-supplied `groups`, `fields` or `downloadLinks` are ignored, and the
   privileged actions (purchase, membership-*) are refused here — server code
   calls them through _lib/mailerlite.js directly. */
'use strict';
const { json, parseBody } = require('./_lib/http');
const { db, configured: firebaseConfigured } = require('./_lib/firebase');
const { upsert, isPublicAction, isKnownAction, roleLabel } = require('./_lib/mailerlite');

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'POST only' });

  const { json: body } = parseBody(event);
  const action = String(body.action || 'subscribe');
  if (!isPublicAction(action)) {
    return isKnownAction(action) ? json(403, { error: 'action not allowed' }) : json(400, { error: 'unknown action' });
  }

  // Only these keys are read — anything else in the body is dropped.
  const r = await upsert(action, {
    email: body.email,
    name: body.name,
    lastName: body.lastName,
    source: body.source,
    redirect: body.redirect,
    role: body.role
  });
  if (r.status === 400) return json(400, { error: r.error });
  if (r.skipped) return json(200, { skipped: r.skipped });
  if (!r.ok) return json(200, { ok: false, status: r.status, already: r.already });

  // Free-library signups create no Firebase Auth account, so without this
  // they'd exist only in MailerLite and never show up in the admin panel.
  // Doc id = sanitized email, so a repeat signup updates lastSeenAt.
  if (action === 'signup-nudge' && firebaseConfigured && db) {
    const email = String(body.email).toLowerCase().trim();
    try {
      const docId = email.replace(/[^\w.@-]+/g, '_').slice(0, 200);
      const ref = db.collection('freeLibrarySignups').doc(docId);
      const snap = await ref.get();
      await ref.set({
        email,
        name: String([body.name, body.lastName].filter(Boolean).join(' ') || (snap.exists ? snap.data().name : '') || '').slice(0, 100),
        source: String(body.source || (snap.exists ? snap.data().source : '') || '').slice(0, 250),
        role: roleLabel(body.role) || (snap.exists ? snap.data().role || '' : ''),
        lastSeenAt: Date.now(),
        createdAt: snap.exists ? snap.data().createdAt : Date.now()
      }, { merge: true });
    } catch (e) {
      // Don't fail the whole signup over an admin-visibility write.
      console.error('freeLibrarySignups write failed', e);
    }
  }

  return json(200, { ok: true, already: r.already, id: r.id });
};
