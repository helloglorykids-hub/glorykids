/* The member platform and Admin Panel actions, run against an in-memory
   Firestore. No network: firebase, email, PayPal and MailerLite are stubbed. */
'use strict';
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const makeFirestore = require('../_fakes/firestore');

const lib = f => require.resolve(path.join(__dirname, '../../netlify/functions/_lib', f));
const stub = (f, exports) => { const p = lib(f); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
const DAY = 86400000, now = Date.now();
const store = {}, sent = [], cancelled = [];
let mailWorks = true, paypalWorks = true;
stub('firebase.js', { db: makeFirestore(store), configured: true, FieldValue: makeFirestore.FieldValue,
  bucket: { file: p => ({ getSignedUrl: async () => ['https://files.test/' + p] }) },
  admin: { auth: () => ({ verifyIdToken: async t => { const u = store.users[t]; if (!u) throw new Error('bad'); return { uid: t, email: u.email, email_verified: u.verified !== false }; }, deleteUser: async () => {}, updateUser: async () => {} }), firestore: { FieldValue: makeFirestore.FieldValue } } });
stub('notify.js', { trySendMail: async m => mailWorks && !!sent.push(m), sendMail: async m => sent.push(m), notifyAdmin: async (subject, text) => sent.push({ to: 'admin', subject, text }) });
stub('rate-limit.js', { allow: async () => true });
stub('tokens.js', { sign: () => 'token', verify: () => null });
stub('mailerlite.js', { upsert: async () => {} });
stub('payfast.js', { cancelSubscription: async () => ({ ok: true }) });
stub('paypal.js', { api: async (m, url) => (paypalWorks ? (m === 'POST' && cancelled.push(url), { ok: true, status: 204, data: {} }) : { ok: false, status: 500, data: {} }) });

const fn = n => require('../../netlify/functions/' + n).handler;
const call = async (name, uid, body, qs) => { const r = await fn(name)({ httpMethod: body ? 'POST' : 'GET', headers: { ...(uid ? { authorization: 'Bearer ' + uid } : {}), 'content-type': 'application/json' }, queryStringParameters: qs || {}, body: body ? JSON.stringify(body) : '' }); return { code: r.statusCode, ...JSON.parse(r.body || '{}') }; };
const user = (email, plan = 'free', planStatus = 'active', x = {}) => ({ email, displayName: email.split('@')[0], plan, planStatus, createdAt: now, ...x });

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  sent.length = cancelled.length = 0; mailWorks = paypalWorks = true;
  store.users = { boss: user('boss@x.org', 'glory_kids', 'active', { isAdmin: true }), owner: user('owner@x.org', 'church', 'active', { orgId: 'owner', isOrgOwner: true }), vol: user('vol@x.org'), solo: user('solo@x.org', 'glory_kids'), free: user('free@x.org') };
  store.orgs = { owner: { ownerUid: 'owner', ownerEmail: 'owner@x.org', orgName: 'Test Church', plan: 'church', planStatus: 'active', locations: 1, seatLimit: 999999, memberEmails: ['vol@x.org'] } };
  store.subscriptions = { so: { uid: 'owner', email: 'owner@x.org', plan: 'church', planKey: 'church_monthly', frequency: 'monthly', priceUSD: 59, status: 'active', provider: 'paypal', ppSubscriptionId: 'I-O', activatedAt: now - 10 * DAY, lastPaymentAt: now - 10 * DAY, createdAt: now - 10 * DAY }, ss: { uid: 'solo', email: 'solo@x.org', plan: 'glory_kids', planKey: 'monthly', frequency: 'monthly', priceUSD: 29.99, status: 'active', provider: 'paypal', ppSubscriptionId: 'I-S', activatedAt: now - 10 * DAY, lastPaymentAt: now - 10 * DAY, createdAt: now - 10 * DAY } };
  store.curriculum = { c1: { title: 'Series', type: 'series', published: true, showInMembers: true, section: 'curriculum', weeks: [{ title: 'One', description: 'Luke 1', files: [{ path: 'lesson-files/a.pdf', name: 'Lesson plan.pdf' }] }], files: [], createdAt: now }, later: { title: 'Soon', type: 'series', published: true, showInMembers: true, publishAt: now + 9 * DAY, weeks: [{ title: 'S', files: [{ path: 'secret.pdf', name: 'x.pdf' }] }], files: [] }, draft: { title: 'Hidden draft', type: 'pack', published: false, files: [], weeks: [] } };
  store.posts = { f1: { title: 'Free one', slug: 'free-one', category: 'free_lessons', published: true, freeWithAccount: true, files: [{ path: 'lesson-files/f.pdf', name: 'Lesson plan.pdf' }], createdAt: now } };
});

test('signed-out visitors get nothing', async () => { assert.equal((await call('member')).code, 401); assert.equal((await call('admin-action', null, { action: 'reply' })).code, 401); });
test('a church owner sees plan, team, library and price', async () => {
  const d = await call('member', 'owner');
  assert.equal(d.membership.plan, 'church'); assert.equal(d.billing.price, 59); assert.deepEqual(d.team.members.map(m => m.email), ['vol@x.org']);
  assert.deepEqual(d.library.map(c => c.id), ['c1']); assert.deepEqual(d.upcoming.map(c => c.id), ['later']);
  assert.ok(!JSON.stringify(d).includes('lesson-files/'), 'file paths stay on the server'); assert.ok(!JSON.stringify(d).includes('Hidden draft'));
});
test('a volunteer gets access through their church, a free account does not', async () => {
  assert.equal((await call('member', 'vol')).membership.active, true); assert.equal((await call('member', 'free')).membership.active, false);
  assert.equal((await call('member-file', 'vol', null, { curriculum: 'c1', week: '0', f: '0' })).code, 200);
  assert.notEqual((await call('member-file', 'free', null, { curriculum: 'c1', week: '0', f: '0' })).code, 200);
  assert.notEqual((await call('member-file', 'vol', null, { curriculum: 'later', week: '0', f: '0' })).code, 200);
});
test('downloads are counted', async () => { await call('member-file', 'solo', null, { curriculum: 'c1', week: '0', f: '0' }); const d = await call('member', 'solo'); assert.equal(d.downloads, 1); assert.equal(d.progress.c_c1_w0.files[0], true); });
test('only admins can look at someone else, and only admins run admin actions', async () => {
  const peek = await call('member', 'solo', null, { as: 'owner' }); assert.equal(peek.code, 403);
  const d = await call('member', 'boss', null, { as: 'owner' }); assert.equal(d.me.email, 'owner@x.org'); assert.equal(d.viewing, true);
  assert.equal((await call('admin-action', 'solo', { action: 'set-plan', uid: 'solo', plan: 'church' })).code, 403);
});
test('setup, saving and ticking off are remembered; bad keys are refused', async () => {
  await call('member', 'solo', { action: 'prefs', prefs: { place: 'home', ages: ['6 to 9'], day: 3, mins: 30 } });
  await call('member', 'solo', { action: 'save', key: 'c_c1_w0', on: true }); await call('member', 'solo', { action: 'step', key: 'c_c1_w0', step: 'print', on: true });
  const d = await call('member', 'solo'); assert.equal(d.prefs.day, 3); assert.deepEqual(d.saved, ['c_c1_w0']); assert.equal(d.progress.c_c1_w0.print, true);
  assert.ok((await call('member', 'solo', { action: 'save', key: '../users', on: true })).code >= 400);
});
test('only the church owner assigns and emails lessons, and only to the team', async () => {
  assert.ok((await call('member', 'vol', { action: 'teach', key: 'c_c1_w0', email: 'vol@x.org' })).code >= 400);
  assert.ok((await call('member', 'owner', { action: 'send-lesson', key: 'c_c1_w0', email: 'stranger@x.org' })).code >= 400); assert.equal(sent.length, 0);
  assert.equal((await call('member', 'owner', { action: 'send-lesson', key: 'c_c1_w0', email: 'vol@x.org', when: 'Sunday' })).code, 200); assert.equal(sent[0].to, 'vol@x.org');
  assert.equal((await call('member', 'vol')).team.teach.c_c1_w0, 'vol@x.org');
});
test('a church message is priority; Jandré’s reply is emailed and shown to them', async () => {
  await call('member', 'owner', { action: 'message', topic: 'A lesson', text: 'Hello' }); const [id] = Object.keys(store.tickets); assert.equal(store.tickets[id].priority, true);
  mailWorks = false; assert.equal((await call('admin-action', 'boss', { action: 'reply', id, text: 'Hi' })).code, 502); assert.equal(store.tickets[id].status, 'open');
  mailWorks = true; assert.equal((await call('admin-action', 'boss', { action: 'reply', id, text: 'Hi' })).code, 200);
  const d = await call('member', 'owner'); assert.equal(d.messages[0].replies[0].text, 'Hi'); assert.equal(store.tickets[id].status, 'resolved');
  assert.ok((await call('member', 'solo', { action: 'reply', id, text: 'not mine' })).code >= 400);
});
test('a form is answered by email', async () => { store.formSubmissions = { f: { data: { email: 'a@b.co', message: 'Price?' }, read: false } }; assert.equal((await call('admin-action', 'boss', { action: 'reply', kind: 'form', id: 'f', text: 'Yes' })).code, 200); assert.equal(sent[0].to, 'a@b.co'); assert.equal(store.formSubmissions.f.read, true); });
test('cancelling keeps access until the paid time ends, for the whole church', async () => {
  const r = await call('membership-cancel', 'owner', {}); assert.equal(r.code, 200); assert.ok(r.endsAt > now); assert.equal(cancelled.length, 1);
  assert.equal((await call('member', 'owner')).membership.active, true); assert.equal((await call('member', 'vol')).membership.active, true);
  store.users.owner.accessEndsAt = store.orgs.owner.accessEndsAt = now - DAY;
  assert.equal((await call('member', 'owner')).membership.active, false); assert.equal((await call('member', 'vol')).membership.active, false);
});
test('if PayPal fails to cancel, nothing changes and support hears about it', async () => { paypalWorks = false; assert.equal((await call('membership-cancel', 'solo', {})).code, 502); assert.equal(store.subscriptions.ss.status, 'active'); assert.equal(Object.keys(store.tickets).length, 1); });
test('changing a plan by hand works both ways', async () => {
  await call('admin-action', 'boss', { action: 'set-plan', uid: 'free', plan: 'church', status: 'active' }); assert.equal((await call('member', 'free')).membership.plan, 'church');
  await call('admin-action', 'boss', { action: 'set-plan', uid: 'free', plan: 'free', status: 'active' }); assert.equal((await call('member', 'free')).membership.active, false);
});
test('an account that is still being charged can’t be deleted', async () => {
  assert.equal((await call('admin-action', 'boss', { action: 'delete-user', uid: 'solo' })).code, 409); assert.ok((await call('member', 'solo', { action: 'delete-account', confirm: 'DELETE' })).code >= 400); assert.ok(store.users.solo);
  assert.equal((await call('member', 'free', { action: 'delete-account', confirm: 'DELETE' })).code, 200); assert.ok(!store.users.free);
});

test('coloring pages and crafts on a free lesson open for members only', async () => {
  store.posts.f1.memberFiles = [{ path: 'lesson-files/members/c.pdf', name: 'Coloring Page.pdf' }];
  const free = await call('member', 'free'), solo = await call('member', 'solo');
  assert.deepEqual(free.free[0].files.map(f => f.name), ['Lesson plan.pdf']); assert.deepEqual(free.free[0].extra.map(f => f.name), ['Coloring Page.pdf']);
  assert.equal(solo.free[0].files.length, 2);
  assert.equal((await call('member-file', 'free', null, { post: 'f1', extra: '1' })).code, 403);
  assert.equal((await call('member-file', 'free', null, { post: 'f1', f: '1' })).code, 403);
  assert.equal((await call('member-file', 'free', null, { post: 'f1' })).files.length, 1);
  assert.equal((await call('member-file', 'free', null, { post: 'f1', f: '0' })).name, 'Lesson plan.pdf');
  assert.equal((await call('member-file', 'solo', null, { post: 'f1', extra: '1' })).files.length, 1);
  assert.equal((await call('member-file', 'solo', null, { post: 'f1', f: '1' })).name, 'Coloring Page.pdf');
  assert.equal((await call('member-file', 'solo', null, { post: 'f1' })).files.length, 2);
});
test('the free lesson PDF needs an email, and never includes members’ files', async () => {
  store.posts.f1.memberFiles = [{ path: 'lesson-files/coloring.pdf', name: 'Coloring.pdf' }];
  for (const email of [undefined, '', 'nope', 'a@b']) assert.equal((await call('free-lesson-file', null, null, { post: 'f1', email })).code, 401);
  const d = await call('free-lesson-file', null, null, { post: 'f1', email: 'mom@x.org' });
  assert.equal(d.code, 200); assert.equal(d.files.length, 1); assert.ok(!JSON.stringify(d).includes('coloring'));
  assert.ok(!JSON.stringify(await call('free-lesson-file', null, null, { post: 'f1', email: 'mom@x.org', f: '1' })).includes('coloring'));
  assert.equal((await call('member-file', null, null, { post: 'f1', extra: '1' })).code, 401);
  assert.equal((await call('member-file', 'free', null, { post: 'f1', extra: '1' })).code, 403);
  assert.equal((await call('member-file', 'free', null, { post: 'f1', f: '1' })).code, 403);
  assert.equal((await call('member-file', 'solo', null, { post: 'f1', extra: '1' })).code, 200);
});
test('a member’s PDF comes with a link that opens it, for when the browser hides the download', async () => {
  const r = await call('member-file', 'solo', null, { curriculum: 'c1', week: '0' });
  assert.ok(r.files.length && r.files.every(f => f.url && (/\.pdf$/.test(f.url) ? f.open : !f.open)));
});
