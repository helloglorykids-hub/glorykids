/* PayPal notices: one charge is logged once, renewals are logged, and a
   notice always reaches the membership linked to that PayPal number.
   No network: firebase, PayPal, email and MailerLite are stubbed. */
'use strict';
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');

const root = path.join(__dirname, '../../netlify/functions');
const stub = (f, exports) => { const p = require.resolve(path.join(root, '_lib', f)); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
const DAY = 86400000, DEL = { del: 1 }, INC = n => ({ inc: n });
let data, verified, mails, n;

const write = (c, id, v) => {
  const d = data[c][id] = data[c][id] || {};
  for (const [k, x] of Object.entries(v)) { if (x === DEL) delete d[k]; else if (x && x.inc) d[k] = (d[k] || 0) + x.inc; else d[k] = x; }
};
const doc = (c, id) => ({ id, async get() { const d = data[c][id]; return { id, exists: !!d, data: () => d && { ...d } }; }, async set(v) { write(c, id, v); } });
const FieldValue = { delete: () => DEL, increment: INC };
const db = {
  collection: c => { data[c] = data[c] || {}; return {
    doc: id => doc(c, id || 'auto' + (++n)),
    async add(v) { write(c, 'auto' + (++n), v); },
    where: (k, _op, v) => ({ async get() { return { docs: Object.entries(data[c]).filter(([, d]) => d[k] === v).map(([id, d]) => ({ id, data: () => d })) }; } })
  }; },
  runTransaction: async f => f({ get: r => r.get(), set: (r, v) => r.set(v) })
};
stub('firebase.js', { db, FieldValue, configured: true, admin: { firestore: { FieldValue } } });
stub('paypal.js', { verifyWebhookSignature: async () => verified });
const real = Module._load;
Module._load = function (req, parent, ...r) {
  if (/_lib.paypal-fulfill/.test((parent && parent.filename) || '') && /mail|notify/i.test(req)) {
    return new Proxy({}, { get: () => async (...a) => { mails.push(a); return {}; } });
  }
  return real.call(this, req, parent, ...r);
};
const { activateSubscription } = require('../../netlify/functions/_lib/paypal-fulfill');
const { handler } = require('../../netlify/functions/paypal-webhook');
const send = (event_type, resource, id) => handler({ httpMethod: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: id || 'WH' + (++n), event_type, resource }) });
const sale = (id, at) => ({ id, billing_agreement_id: 'I-1', amount: { total: '29.99' }, create_time: new Date(at).toISOString() });
const paid = () => Object.values(data.payments).filter(p => p.status === 'paid');

beforeEach(() => {
  n = 0; verified = true; mails = [];
  data = { users: { u1: {} }, payments: {}, subscriptions: { s1: { uid: 'u1', email: 'a@example.com', planKey: 'monthly', status: 'pending', priceUSD: 29.99, ppSubscriptionId: 'I-1' } } };
});

test('a first payment that arrives three ways is logged once', async () => {
  await activateSubscription({ subId: 's1', ppEventId: 'confirm:I-1', amountUSD: 29.99 });
  const mailed = mails.length;
  await send('BILLING.SUBSCRIPTION.ACTIVATED', { id: 'I-1', custom_id: 's1' });
  await send('PAYMENT.SALE.COMPLETED', sale('T1', Date.now()));
  assert.equal(paid().length, 1);
  assert.equal(data.subscriptions.s1.paymentCount, 1);
  assert.equal(mails.length, mailed);
});

test('a renewal is logged once, even when PayPal repeats the notice', async () => {
  Object.assign(data.subscriptions.s1, { status: 'active', firstPaymentRecorded: true, lastPaymentAt: Date.now() - 31 * DAY });
  const at = Date.now();
  await send('PAYMENT.SALE.COMPLETED', sale('T2', at), 'WH-A');
  await send('PAYMENT.SALE.COMPLETED', sale('T2', at), 'WH-A');
  assert.equal(paid().length, 1);
  assert.match(data.payments['pp-T2'].note, /renewal/);
  assert.equal(data.subscriptions.s1.lastPaymentAt, at);
});

test('paying after a failed payment is logged and reopens access', async () => {
  Object.assign(data.subscriptions.s1, { status: 'active', firstPaymentRecorded: true, lastPaymentAt: Date.now() - 35 * DAY });
  await send('BILLING.SUBSCRIPTION.PAYMENT.FAILED', { id: 'I-1' });
  await send('BILLING.SUBSCRIPTION.SUSPENDED', { id: 'I-1' });
  assert.equal(data.subscriptions.s1.status, 'past_due');
  assert.equal(Object.values(data.payments).filter(p => p.status === 'failed').length, 1);
  await send('PAYMENT.SALE.COMPLETED', sale('T3', Date.now()));
  assert.equal(data.subscriptions.s1.status, 'active');
  assert.equal(data.users.u1.planStatus, 'active');
  assert.equal(paid().length, 1);
});

test('a cancel reaches the linked membership, not an unused checkout attempt', async () => {
  Object.assign(data.subscriptions.s1, { status: 'active', firstPaymentRecorded: true, lastPaymentAt: Date.now() });
  data.subscriptions.old = { uid: 'u1', status: 'pending' };
  await send('BILLING.SUBSCRIPTION.CANCELLED', { id: 'I-1', custom_id: 'old' });
  await send('BILLING.SUBSCRIPTION.CANCELLED', { id: 'I-1', custom_id: 'old' });
  assert.equal(data.subscriptions.s1.status, 'cancelled');
  assert.equal(data.subscriptions.old.status, 'pending');
  assert.equal(Object.values(data.payments).filter(p => p.status === 'info').length, 1);
});

test('an unverified notice changes nothing', async () => {
  verified = false;
  const r = await send('BILLING.SUBSCRIPTION.CANCELLED', { id: 'I-1' });
  assert.equal(r.statusCode, 400);
  assert.equal(data.subscriptions.s1.status, 'pending');
});
