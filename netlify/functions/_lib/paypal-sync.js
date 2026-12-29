/* Brings one subscription record up to date with PayPal's own record of it:
   status, last payment, next payment, and any renewal the webhook never told
   us about. Reads from PayPal only (GET). Never changes who has access. */
'use strict';
const { db } = require('./firebase');
const { api } = require('./paypal');

const DAY = 86400000;
const at = t => { const n = Date.parse(t || ''); return Number.isFinite(n) ? n : null; };

async function syncFromPayPal(ref, sub) {
  const now = Date.now(), path = `/v1/billing/subscriptions/${encodeURIComponent(sub.ppSubscriptionId)}`;
  let status, patch = { ppRealStatusCheckedAt: now }, renewals = 0;
  try {
    const { ok, data } = await api('GET', path);
    if (!ok) status = 'lookup-failed:' + (data.name || 'unknown');
    else {
      status = data.status;
      const info = data.billing_info || {}, last = at(info.last_payment && info.last_payment.time);
      const who = data.subscriber || {}, n = who.name || {};
      Object.assign(patch, {
        ppLastPaymentAt: last, ppNextPaymentAt: at(info.next_billing_time),
        ppFailedPayments: Number(info.failed_payments_count) || 0,
        ppPayerEmail: who.email_address || '', ppPayerName: [n.given_name, n.surname].filter(Boolean).join(' ')
      });
      if (last && last > (sub.lastPaymentAt || 0) + DAY) {
        renewals = await addMissedPayments(ref.id, sub, path);
        patch.lastPaymentAt = last;
      }
    }
  } catch (e) { console.error('paypal-sync', ref.id, e && e.message); status = 'lookup-error'; }
  patch.ppRealStatus = status;
  await ref.set(patch, { merge: true }).catch(() => {});
  return { status, patch, renewals };
}

async function addMissedPayments(subId, sub, path) {
  const from = new Date(sub.lastPaymentAt || sub.createdAt || Date.now() - 365 * DAY).toISOString();
  const { ok, data } = await api('GET', `${path}/transactions?start_time=${encodeURIComponent(from)}&end_time=${encodeURIComponent(new Date().toISOString())}`);
  if (!ok) return 0;
  const have = (await db.collection('payments').where('subscriptionId', '==', subId).get()).docs.map(d => d.data()).filter(p => p.status === 'paid').map(p => p.date);
  let added = 0;
  for (const t of data.transactions || []) {
    const when = at(t.time), gross = t.amount_with_breakdown && t.amount_with_breakdown.gross_amount;
    // The same charge can be a few hours apart between our clock and PayPal's.
    if (t.status !== 'COMPLETED' || !when || !gross || have.some(h => Math.abs(h - when) < 2 * DAY)) continue;
    await db.collection('payments').doc('pp-' + t.id).set({
      uid: sub.uid, email: sub.email, amount: Number(gross.value) || 0, date: when,
      note: `Membership — renewal (${sub.planKey || 'monthly'})`, status: 'paid', source: 'paypal-membership',
      subscriptionId: subId, ppSubscriptionId: sub.ppSubscriptionId
    });
    have.push(when); added++;
  }
  return added;
}

module.exports = { syncFromPayPal };
