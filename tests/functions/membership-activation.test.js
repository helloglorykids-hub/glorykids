/* Tests for membership activation: the confirm step after PayPal checkout
   and the admin "Link payment" action. No network: firebase, paypal and
   fulfilment modules are stubbed. */
'use strict';
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const lib = f => require.resolve(path.join(__dirname, '../../netlify/functions/_lib', f));
const stub = (f, exports) => { const p = lib(f); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };

const PLAN_IDS = require('../../netlify/functions/_lib/paypal-plan-ids');

let subs, users, ppSubs, activated;
const docRef = (col, id) => ({
  id,
  async get() { const d = col[id]; return { exists: !!d, data: () => d }; },
  async set(v) { col[id] = Object.assign(col[id] || {}, v); }
});
stub('firebase.js', {
  admin: { auth: () => ({ verifyIdToken: async t => ({ uid: t }) }) },
  db: { collection: name => ({ doc: id => docRef(name === 'users' ? users : subs, id) }) },
  configured: true
});
stub('paypal.js', {
  api: async (method, url) => {
    const id = decodeURIComponent(url.split('/').pop());
    return ppSubs[id] ? { ok: true, data: ppSubs[id] } : { ok: false, data: { name: 'RESOURCE_NOT_FOUND' } };
  }
});
stub('paypal-fulfill.js', { activateSubscription: async a => { activated.push(a); return { ok: true }; } });

const confirm = require('../../netlify/functions/paypal-subscription-confirm').handler;
const adminActivate = require('../../netlify/functions/admin-activate-subscription').handler;
const call = (h, uid, body) => h({ httpMethod: 'POST', headers: { authorization: 'Bearer ' + uid, 'content-type': 'application/json' }, body: JSON.stringify(body), isBase64Encoded: false });

beforeEach(() => {
  subs = {
    s1: { uid: 'u1', planKey: 'individual_monthly', status: 'pending' },
    s2: { uid: 'u1', planKey: 'monthly', status: 'pending' }
  };
  users = { admin1: { isAdmin: true }, u1: {} };
  ppSubs = {
    'I-PAID': { status: 'ACTIVE', plan_id: PLAN_IDS.monthly, custom_id: 's1', billing_info: { last_payment: { amount: { value: '29.99' } } } },
    'I-APPROVED': { status: 'APPROVAL_PENDING', plan_id: PLAN_IDS.monthly, custom_id: 's1' },
    'I-OTHER': { status: 'ACTIVE', plan_id: PLAN_IDS.monthly, custom_id: 's2' }
  };
  activated = [];
});

test('every plan key the checkout accepts has an expected PayPal plan', () => {
  for (const k of ['monthly', 'individual_monthly', 'church', 'church_monthly']) assert.ok(PLAN_IDS[k], k);
});

test('confirm: individual_monthly checkout (This Month page) activates', async () => {
  const res = await call(confirm, 'u1', { subId: 's1', ppSubscriptionId: 'I-PAID' });
  assert.equal(res.statusCode, 200);
  assert.equal(activated.length, 1);
  assert.equal(activated[0].amountUSD, 29.99);
});

test('confirm: not yet ACTIVE returns 202 so the browser retries', async () => {
  const res = await call(confirm, 'u1', { subId: 's1', ppSubscriptionId: 'I-APPROVED' });
  assert.equal(res.statusCode, 202);
  assert.equal(activated.length, 0);
});

test('admin: refuses to activate with no PayPal ID unless free access is confirmed', async () => {
  const res = await call(adminActivate, 'admin1', { subId: 's1' });
  assert.equal(res.statusCode, 400);
  assert.equal(activated.length, 0);
});

test('admin: free (comped) membership is recorded as such', async () => {
  const res = await call(adminActivate, 'admin1', { subId: 's1', comp: true });
  assert.equal(res.statusCode, 200);
  assert.equal(subs.s1.comped, true);
  assert.equal(activated.length, 1);
});

test('admin: a real ACTIVE PayPal payment is verified and linked', async () => {
  const res = await call(adminActivate, 'admin1', { subId: 's1', ppSubscriptionId: ' I-PAID ' });
  assert.equal(res.statusCode, 200);
  assert.equal(subs.s1.ppSubscriptionId, 'I-PAID');
  assert.equal(activated[0].amountUSD, 29.99);
});

test('admin: unknown, unpaid, or another checkout\'s PayPal ID is rejected', async () => {
  for (const id of ['I-NOPE', 'I-APPROVED', 'I-OTHER']) {
    const res = await call(adminActivate, 'admin1', { subId: 's1', ppSubscriptionId: id });
    assert.equal(res.statusCode, 400, id);
  }
  assert.equal(activated.length, 0);
});

test('admin: non-admins are refused', async () => {
  const res = await call(adminActivate, 'u1', { subId: 's1', comp: true });
  assert.equal(res.statusCode, 403);
});
