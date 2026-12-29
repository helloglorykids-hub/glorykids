/* POST /api/admin-activate-subscription
   Header: Authorization: Bearer <Firebase ID token>  (must belong to an admin)
   Body (JSON): { subId, ppSubscriptionId? }

   Manual escape hatch for a subscription stuck at status:'pending' — the
   customer paid on PayPal, but the browser closed before onApprove's confirm
   call finished AND the paypal-webhook fallback never (or hasn't yet) caught
   it either. Reuses the exact same idempotent activateSubscription() that
   the normal confirm/webhook paths call, so the member ends up in the same
   state either way — account flip, payment log entry, MailerLite sync, the
   lot — just triggered by an admin instead of PayPal.

   If given, ppSubscriptionId is saved on the subscription doc first so the
   Subscriptions tab shows "PayPal" as the provider and the record is linked
   for future reference — same as paypal-subscription-confirm.js does. */
'use strict';
const { admin, db, configured } = require('./_lib/firebase');
const { activateSubscription } = require('./_lib/paypal-fulfill');
const { api } = require('./_lib/paypal');
const EXPECTED_PP_PLAN_ID = require('./_lib/paypal-plan-ids');
const { json, parseBody } = require('./_lib/http');

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'POST only' });
  if (!configured || !db) return json(503, { error: 'Unavailable — please try again shortly.' });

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

  const { json: body } = parseBody(event);
  const subId = body && body.subId;
  const ppSubscriptionId = body && body.ppSubscriptionId ? String(body.ppSubscriptionId).trim() : '';
  const comp = body && body.comp === true;
  if (!subId) return json(400, { error: 'Missing subId.' });
  // Without a PayPal ID this is a free (comped) membership — the admin UI
  // asks for explicit confirmation of that. Never activate silently.
  if (!ppSubscriptionId && !comp) return json(400, { error: 'Paste the PayPal subscription ID (starts with "I-"), or confirm a free membership.' });

  const subRef = db.collection('subscriptions').doc(String(subId));
  const subSnap = await subRef.get();
  if (!subSnap.exists) return json(404, { error: 'Subscription not found.' });
  const sub = subSnap.data();

  let amountUSD;
  if (ppSubscriptionId) {
    // Verify with PayPal before granting access: the ID must exist, be
    // ACTIVE, and be for the plan this checkout was started on.
    const { ok, data: ppSub } = await api('GET', `/v1/billing/subscriptions/${encodeURIComponent(ppSubscriptionId)}`);
    if (!ok) return json(400, { error: 'PayPal has no subscription with that ID — check it and try again.' });
    if (ppSub.status !== 'ACTIVE') return json(400, { error: `PayPal says this subscription is ${ppSub.status}, not ACTIVE — no payment to link.` });
    const expectedPlanId = EXPECTED_PP_PLAN_ID[sub.planKey];
    if (expectedPlanId && ppSub.plan_id !== expectedPlanId) return json(400, { error: 'That PayPal subscription is for a different plan.' });
    const other = ppSub.custom_id && ppSub.custom_id !== String(subId) ? (await db.collection('subscriptions').doc(ppSub.custom_id).get()).data() : null;
    // An already-open membership may have been paid through another of the
    // same person's attempts. That is still their payment.
    if (ppSub.custom_id && ppSub.custom_id !== String(subId) && !(sub.status === 'active' && other && other.uid === sub.uid)) {
      // Paid through another of this member's checkout attempts — that
      // record is the one to activate (the webhook normally does it).
      return json(400, { error: 'That PayPal payment belongs to a different checkout record (' + ppSub.custom_id + '). Activate that row instead.' });
    }
    const lastPayment = ppSub.billing_info && ppSub.billing_info.last_payment;
    amountUSD = lastPayment && lastPayment.amount ? Number(lastPayment.amount.value) : undefined;
    await subRef.set({ ppSubscriptionId, ppPlanId: ppSub.plan_id || null }, { merge: true });
    // Already open: only the link was missing. Don't log or email a second first payment.
    if (sub.status === 'active') return json(200, { ok: true, linked: true });
  } else {
    await subRef.set({ comped: true, compedBy: adminUid, compedAt: Date.now() }, { merge: true });
  }

  const result = await activateSubscription({ subId, ppEventId: 'manual:' + adminUid + ':' + Date.now(), amountUSD });
  if (!result.ok) return json(500, { error: result.reason || 'Activation failed.' });

  return json(200, { ok: true });
};
