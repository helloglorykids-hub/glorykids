/* PayPal check, missed renewals, linking a payment, cancelling, and names on
   new members. Real code over an in-memory database; PayPal is stubbed. */
'use strict';
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const makeFirestore = require('../_fakes/firestore');

const lib = f => require.resolve(path.join(__dirname, '../../netlify/functions/_lib', f));
const stub = (f, exports) => { const p = lib(f); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
const DAY = 86400000, iso = n => new Date(n).toISOString(), now = Date.now();
const store = {}, calls = []; let pp;
const db = makeFirestore(store);
stub('firebase.js', { admin: { auth: () => ({ verifyIdToken: async t => ({ uid: t }) }) }, db, configured: true, FieldValue: makeFirestore.FieldValue });
stub('paypal.js', { api: async (m, url) => {
  calls.push(m + ' ' + url);
  if (m === 'POST') return { ok: true, status: 204, data: {} };
  const id = url.split('/')[4].split('?')[0];
  if (!pp[id]) return { ok: false, data: { name: 'RESOURCE_NOT_FOUND' } };
  return { ok: true, data: /\/transactions\?/.test(url) ? { transactions: pp[id].tx || [] } : pp[id] };
} });
stub('mailerlite.js', { upsert: async () => {} });
stub('notify.js', { trySendMail: async () => true, sendMail: async () => true, notifyAdmin: async () => true });

const load = f => require('../../netlify/functions/' + f).handler;
const check = load('admin-check-subscriptions'), activate = load('admin-activate-subscription'), cancel = load('membership-cancel');
const { activateSubscription } = require('../../netlify/functions/_lib/paypal-fulfill');
const call = async (h, uid, body = {}) => { const r = await h({ httpMethod: 'POST', headers: { authorization: 'Bearer ' + uid, 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { code: r.statusCode, ...JSON.parse(r.body) }; };

const first = now - 70 * DAY, second = now - 40 * DAY, third = now - 10 * DAY;
beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  calls.length = 0;
  Object.assign(store, {
    users: { boss: { isAdmin: true }, m1: { plan: 'glory_kids', planStatus: 'active' }, m2: { plan: 'glory_kids', planStatus: 'active' }, m3: { plan: 'glory_kids', planStatus: 'active' } },
    subscriptions: {
      a: { uid: 'm1', email: 'm1@x.org', planKey: 'monthly', frequency: 'monthly', plan: 'glory_kids', status: 'active', ppSubscriptionId: 'I-A', lastPaymentAt: first, createdAt: first },
      b: { uid: 'm2', email: 'm2@x.org', planKey: 'monthly', frequency: 'monthly', plan: 'glory_kids', status: 'active', lastPaymentAt: first },
      b0: { uid: 'm2', email: 'm2@x.org', planKey: 'monthly', status: 'pending' },
      c: { uid: 'm3', email: 'm3@x.org', planKey: 'annual', frequency: 'annual', plan: 'glory_kids', status: 'active', paidOnce: true, lastPaymentAt: first }
    },
    payments: { p1: { subscriptionId: 'a', status: 'paid', amount: 29.99, date: first } }
  });
  const tx = (id, t) => ({ id, status: 'COMPLETED', time: iso(t), amount_with_breakdown: { gross_amount: { value: '29.99' } } });
  const plan_id = require('../../netlify/functions/_lib/paypal-plan-ids').monthly;
  pp = {
    'I-A': { status: 'ACTIVE', plan_id, custom_id: 'a', subscriber: { email_address: 'pay@x.org', name: { given_name: 'Ann', surname: 'Lee' } }, billing_info: { last_payment: { time: iso(third) }, next_billing_time: iso(now + 20 * DAY) }, tx: [tx('T1', first - 3600000), tx('T2', second), tx('T3', third)] },
    'I-B': { status: 'ACTIVE', plan_id, custom_id: 'b0', billing_info: {} },
    'I-Z': { status: 'ACTIVE', plan_id, custom_id: 'a', billing_info: {} }
  };
});

test('check adds the renewals we missed, once, and only ever reads from PayPal', async () => {
  const r = await call(check, 'boss');
  assert.equal(r.checked, 1); assert.equal(r.all[0].renewals, 2); assert.deepEqual(r.mismatches, []);
  assert.deepEqual(r.unlinked.map(u => u.email), ['m2@x.org']);
  assert.equal(Object.keys(store.payments).length, 3);
  assert.ok(Math.abs(store.subscriptions.a.lastPaymentAt - third) < 1000);
  assert.equal(store.subscriptions.a.ppPayerName, 'Ann Lee');
  assert.equal((await call(check, 'boss')).all[0].renewals, 0);
  assert.equal(Object.keys(store.payments).length, 3);
  assert.ok(calls.every(c => c.startsWith('GET ')));
});
test('check is for admins only', async () => { assert.equal((await call(check, 'm1')).code, 403); });

test('a new member gets their email and name even if their profile was not saved yet', async () => {
  store.subscriptions.n = { uid: 'new1', email: 'new@x.org', name: 'New Person', planKey: 'monthly', plan: 'glory_kids', status: 'pending', createdAt: now };
  await activateSubscription({ subId: 'n', ppEventId: 'e1', amountUSD: 29.99 });
  const u = store.users.new1;
  assert.deepEqual([u.email, u.displayName, u.isAdmin, u.plan], ['new@x.org', 'New Person', false, 'glory_kids']);
});
test('joining never overwrites a name, email or admin right already there', async () => {
  store.users.boss = { isAdmin: true, email: 'b@x.org', displayName: 'Boss', createdAt: 5 };
  store.subscriptions.n = { uid: 'boss', email: 'other@x.org', name: 'Other', planKey: 'monthly', plan: 'glory_kids', status: 'pending' };
  await activateSubscription({ subId: 'n', ppEventId: 'e1' });
  const u = store.users.boss;
  assert.deepEqual([u.email, u.displayName, u.isAdmin, u.createdAt], ['b@x.org', 'Boss', true, 5]);
});

test('linking a payment to an open membership logs no second payment, and refuses someone else’s', async () => {
  assert.equal((await call(activate, 'boss', { subId: 'b', ppSubscriptionId: 'I-Z' })).code, 400);
  const r = await call(activate, 'boss', { subId: 'b', ppSubscriptionId: 'I-B' });
  assert.equal(r.linked, true); assert.equal(store.subscriptions.b.ppSubscriptionId, 'I-B');
  assert.equal(Object.keys(store.payments).length, 1);
});

test('cancelling keeps access to the end of the latest PayPal month', async () => {
  assert.equal((await call(cancel, 'm1')).code, 200);
  assert.ok(store.users.m1.accessEndsAt > now + 15 * DAY);
  assert.ok(calls.some(c => /^POST .*I-A\/cancel$/.test(c)));
});
test('cancelling a paid-once year keeps the year and calls nobody', async () => {
  assert.equal((await call(cancel, 'm3')).code, 200);
  assert.ok(store.users.m3.accessEndsAt > now + 280 * DAY);
  assert.equal(calls.length, 0);
});
test('cancelling with no PayPal number changes nothing and tells support', async () => {
  assert.equal((await call(cancel, 'm2')).code, 502);
  assert.equal(store.subscriptions.b.status, 'active'); assert.equal(Object.keys(store.tickets).length, 1);
});
test('cancelling stops the open membership, not a newer unfinished attempt', async () => {
  store.subscriptions.z = { uid: 'm1', email: 'm1@x.org', planKey: 'monthly', status: 'pending', createdAt: now };
  await call(cancel, 'm1');
  assert.equal(store.subscriptions.a.status, 'cancelled'); assert.equal(store.subscriptions.z.status, 'pending');
});
