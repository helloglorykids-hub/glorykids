/* POST /api/admin-check-subscriptions
   Header: Authorization: Bearer <Firebase ID token>  (must belong to an admin)

   Cross-checks every subscription we think is 'active' or 'past_due' against
   PayPal's own record of it. Exists because a PayPal subscription can be
   quietly EXPIRED, CANCELLED or SUSPENDED on PayPal's side — most commonly
   because a Plan was misconfigured with a fixed cycle count instead of
   "until cancelled" (annual plans have hit this) — while our Firestore doc
   still says active, since nothing here ever told us otherwise. Renewal
   silently not happening looks identical to renewal succeeding until the
   member's access lapses with no warning.

   Read-only against PayPal (GET only). It never flips our own status or
   access. It records what PayPal reports and adds any renewal payment the
   webhook missed (see _lib/paypal-sync.js). */
'use strict';
const { admin, db } = require('./_lib/firebase');
const { syncFromPayPal } = require('./_lib/paypal-sync');
const { json } = require('./_lib/http');

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'POST only' });
  if (!db) return json(503, { error: 'Unavailable — please try again shortly.' });

  const authz = event.headers.authorization || event.headers.Authorization || '';
  const idToken = authz.replace(/^Bearer\s+/i, '');
  if (!idToken) return json(401, { error: 'Please sign in.' });

  let adminUid;
  try {
    adminUid = (await admin.auth().verifyIdToken(idToken)).uid;
  } catch (e) {
    return json(401, { error: 'Your session expired — please sign in again.' });
  }
  const callerRec = (await db.collection('users').doc(adminUid).get()).data();
  if (!callerRec || callerRec.isAdmin !== true) return json(403, { error: 'Admins only.' });

  const snap = await db.collection('subscriptions')
    .where('status', 'in', ['active', 'past_due'])
    .get();

  const results = [], unlinked = [];
  await Promise.all(snap.docs.map(async doc => {
    const sub = doc.data();
    if (!sub.ppSubscriptionId) {
      // Free and paid-once memberships have nothing to compare. Anyone else
      // is marked as paying with no PayPal payment behind it, so say so.
      if (!sub.comped && !sub.paidOnce && !sub.pfToken) unlinked.push({ id: doc.id, email: sub.email, name: sub.name || '' });
      return;
    }
    const { status, renewals, patch } = await syncFromPayPal(doc.ref, sub);
    results.push({ id: doc.id, email: sub.email, planKey: sub.planKey, ourStatus: sub.status, ppRealStatus: status,
      lastPaymentAt: patch.ppLastPaymentAt || null, nextPaymentAt: patch.ppNextPaymentAt || null, failed: patch.ppFailedPayments || 0,
      renewals, mismatch: status !== 'ACTIVE' });
  }));

  return json(200, { ok: true, checked: results.length, mismatches: results.filter(r => r.mismatch), all: results, unlinked });
};
