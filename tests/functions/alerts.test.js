/* The emails Jandré gets, and the welcome a new member gets. No network:
   an in-memory database and a stand-in mailbox. */
'use strict';
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
process.env.TOKEN_SECRET = 'test';

const lib = f => require.resolve(path.join(__dirname, '../../netlify/functions/_lib', f));
const stub = (f, exports) => { const p = lib(f); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };

let data, admins, mails, mailWorks, n = 0;
const DEL = Symbol('delete');
const snap = (col, id) => ({ id, exists: !!(data[col] || {})[id], data: () => (data[col] || {})[id], ref: doc(col, id) });
function doc(col, id = 'auto' + ++n) {
  return { id, get: async () => snap(col, id), set: async (v, o) => { data[col] = data[col] || {}; const to = o && o.merge ? { ...data[col][id] } : {};
    Object.entries(v).forEach(([k, x]) => { if (x === DEL) delete to[k]; else to[k] = x; }); data[col][id] = to; } };
}
const db = {
  collection: col => ({ doc: id => doc(col, id), add: async v => { const d = doc(col); await d.set(v); return d; },
    where: (k, op, v) => ({ get: async () => ({ docs: Object.keys(data[col] || {}).filter(i => (op === '>' ? data[col][i][k] > v : data[col][i][k] === v)).map(i => snap(col, i)) }) }) }),
  runTransaction: async f => f({ get: r => r.get(), set: (r, v, o) => r.set(v, o) })
};
stub('firebase.js', { db, configured: true, FieldValue: { delete: () => DEL, increment: x => x }, admin: { auth: () => ({ verifyIdToken: async t => ({ uid: t, email: t + '@x.com', name: 'Ann Lee' }) }) } });
stub('notify.js', { notifyAdmin: async (subject, text, o = {}) => { admins.push({ subject, text, ...o }); return true; }, sendMail: async m => { mails.push(m); }, trySendMail: async m => { if (mailWorks) mails.push(m); return mailWorks; } });
stub('mailerlite.js', { upsert: async () => ({ ok: true }) });
const F = f => require('../../netlify/functions/' + f);
const post = (h, body, token) => h({ httpMethod: 'POST', headers: { 'content-type': 'application/json', 'x-nf-client-connection-ip': '1.2.3.4', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body) });
beforeEach(() => { data = {}; admins = []; mails = []; mailWorks = true; });

test('a contact message emails Jandré, and Reply goes to the person', async () => {
  await post(F('form-submit').handler, { formId: 'contact', newsletter: true, data: { firstName: 'Ann', email: 'Ann@x.com', message: 'Help me join' } });
  assert.equal(admins.length, 1);
  assert.match(admins[0].text, /Help me join/);
  assert.equal(admins[0].replyTo, 'ann@x.com');
});
test('a newsletter signup or a caught bot does not', async () => {
  await post(F('form-submit').handler, { formId: 'newsletter', newsletter: true, data: { email: 'a@x.com' } });
  await post(F('form-submit').handler, { formId: 'contact', _hp: 'bot', data: { email: 'a@x.com', message: 'spam' } });
  assert.equal(admins.length, 0);
});

test('PayPal failing in the browser emails once, and names the member from our own record', async () => {
  data.subscriptions = { s1: { uid: 'ann', email: 'ann@x.com', name: 'Ann Lee', planKey: 'monthly', status: 'pending', createdAt: Date.now() } };
  const go = () => post(F('checkout-alert').handler, { kind: 'join-paypal', detail: 'INSTRUMENT_DECLINED', subId: 's1', email: 'other@x.com' }, 'ann');
  await go(); await go();
  assert.equal(admins.length, 1);
  assert.match(admins[0].subject, /ann@x\.com/);
  assert.match(admins[0].text, /INSTRUMENT_DECLINED/);
  assert.ok(data.subscriptions.s1.alertedAt);
});
test('no email when it was paid after all, and none for made-up problems', async () => {
  data.subscriptions = { s1: { uid: 'ann', email: 'ann@x.com', status: 'active' } };
  await post(F('checkout-alert').handler, { kind: 'join-confirm', subId: 's1' }, 'ann');
  assert.equal((await post(F('checkout-alert').handler, { kind: 'constructor' })).statusCode, 400);
  assert.equal(admins.length, 0);
});
test('a stranger cannot flood the inbox', async () => {
  for (let i = 0; i < 20; i++) await post(F('checkout-alert').handler, { kind: 'signup', email: `p${i}@x.com` });
  assert.equal(admins.length, 6);
});

test('unfinished joins: one email per person, after 30 minutes, never for someone who finished', async () => {
  const now = Date.now(), m = 60000, s = (uid, ago, x = {}) => ({ uid, email: uid + '@x.com', planKey: 'monthly', status: 'pending', createdAt: now - ago * m, ...x });
  data.subscriptions = { a1: s('ann', 60), a2: s('ann', 45), b: s('bob', 5), c1: s('cat', 90), c2: s('cat', 80, { status: 'active' }), d: s('dan', 60 * 30), e: s('eve', 60, { alertedAt: 1 }) };
  data.orders = { o1: { buyerEmail: 'fay@x.com', status: 'pending', totalUSD: 35, items: [{ title: 'Identity' }], createdAt: now - 40 * m }, o2: { buyerEmail: 'gus@x.com', status: 'paid', createdAt: now - 40 * m } };
  const { run } = F('checkout-watch');
  assert.equal(await run(now), 2);
  assert.match(admins[0].text, /ann@x\.com[\s\S]*2 times[\s\S]*login\.html\?redirect=/);
  assert.match(admins[1].text, /fay@x\.com[\s\S]*Identity/);
  assert.equal(await run(now + 30 * m), 1); // only Bob is new
  assert.match(admins[2].text, /bob@x\.com/);
});

test('a new member gets the welcome once, and renewals do not send it again', async () => {
  data.subscriptions = { s1: { uid: 'ann', email: 'ann@x.com', name: 'Ann <b>Lee', plan: 'glory_kids', planKey: 'monthly', status: 'pending', createdAt: 1 } };
  const { activateSubscription } = F('_lib/paypal-fulfill');
  await activateSubscription({ subId: 's1', ppEventId: 'confirm:1', amountUSD: 29.99 });
  await activateSubscription({ subId: 's1', ppEventId: 'WH-1' });
  await activateSubscription({ subId: 's1', ppEventId: 'WH-2', sale: { id: 'S2', paidAt: Date.now() + 31 * 86400000 } });
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, 'ann@x.com');
  assert.match(mails[0].html, /Hi Ann,/);
  assert.doesNotMatch(mails[0].html + mails[0].text, /%%|\{\$|undefined/);
  assert.equal(admins.length, 1);
  assert.match(admins[0].text, /welcome email has gone out/);
});
test('churches get the team steps, and a failed welcome tells Jandré without blocking access', async () => {
  const { welcomeEmail } = F('_lib/member-welcome');
  const c = welcomeEmail({ name: 'Mo', email: 'm@x.com', church: true, orgName: 'Grace & Co' });
  assert.match(c.html, /Grace &amp; Co now has[\s\S]*Add your team/);
  assert.doesNotMatch(welcomeEmail({ email: 'm@x.com' }).html, /Add your team/);
  mailWorks = false;
  data.subscriptions = { s1: { uid: 'ann', email: 'ann@x.com', plan: 'glory_kids', planKey: 'monthly', status: 'pending', createdAt: 1 } };
  await F('_lib/paypal-fulfill').activateSubscription({ subId: 's1', ppEventId: 'x' });
  assert.equal(data.users.ann.planStatus, 'active');
  assert.match(admins[0].text, /did NOT go out/);
});
test('a failed renewal and a cancellation each tell Jandré once', async () => {
  data.subscriptions = { s1: { uid: 'ann', email: 'ann@x.com', plan: 'glory_kids', planKey: 'monthly', status: 'active', lastPaymentAt: Date.now() } };
  const { deactivateSubscription: d } = F('_lib/paypal-fulfill');
  await d({ subId: 's1', status: 'past_due' }); await d({ subId: 's1', status: 'past_due' }); await d({ subId: 's1', status: 'cancelled' });
  assert.deepEqual(admins.map(a => /failed/.test(a.subject) ? 'failed' : 'cancelled'), ['failed', 'cancelled']);
});
