/* Security tests for POST /api/mailerlite.
   No network: global fetch is replaced with a recorder, and the Firebase
   module is stubbed so these run without credentials or node_modules. */
'use strict';
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const MEMBERS = 'members-group-id';
const NEWSLETTER = 'newsletter-group-id';
const CUSTOMERS = 'customers-group-id';
process.env.MAILERLITE_API_KEY = 'test-key';
process.env.MAILERLITE_GROUP_MEMBERS = MEMBERS;
process.env.MAILERLITE_GROUP_NEWSLETTER = NEWSLETTER;
process.env.MAILERLITE_GROUP_CUSTOMERS = CUSTOMERS;

// Stub Firebase before the handler requires it.
const fbPath = require.resolve(path.join(__dirname, '../../netlify/functions/_lib/firebase.js'));
require.cache[fbPath] = { id: fbPath, filename: fbPath, loaded: true, exports: { db: null, configured: false } };

let calls = [];
global.fetch = async (url, opts = {}) => {
  calls.push({ url, method: opts.method, body: opts.body ? JSON.parse(opts.body) : null });
  const isGet = opts.method === 'GET';
  return { ok: true, status: 200, json: async () => (isGet ? { data: { groups: [] } } : { data: { id: 'sub-1' } }) };
};

const { handler } = require('../../netlify/functions/mailerlite');
const mailerlite = require('../../netlify/functions/_lib/mailerlite');
const post = body => handler({ httpMethod: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), isBase64Encoded: false });
const upserts = () => calls.filter(c => c.method === 'POST');
const sentGroups = () => upserts().flatMap(c => c.body.groups || []);

beforeEach(() => { calls = []; });

test('a stranger cannot trigger membership-welcome (or any membership action)', async () => {
  for (const action of ['membership-welcome', 'membership-payment-failed', 'membership-cancelled']) {
    const res = await post({ action, email: 'stranger@example.com', fields: { membership_plan: 'annual' } });
    assert.equal(res.statusCode, 403, action);
  }
  assert.equal(calls.length, 0, 'MailerLite must not be called at all');
});

test('a stranger cannot add an email to Members by passing groups/fields on a public action', async () => {
  const res = await post({
    action: 'subscribe',
    email: 'stranger@example.com',
    groups: [MEMBERS, CUSTOMERS],
    fields: { membership_status: 'active', membership_plan: 'annual' },
    downloadLinks: ['https://evil.example/x']
  });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(sentGroups(), [NEWSLETTER], 'only the action’s own group is sent');
  const fields = upserts()[0].body.fields;
  assert.ok(!('membership_status' in fields) && !('membership_plan' in fields) && !('last_download_links' in fields));
});

test('a stranger cannot trigger purchase (customers group) from the browser', async () => {
  const res = await post({ action: 'purchase', email: 'stranger@example.com' });
  assert.equal(res.statusCode, 403);
  assert.equal(calls.length, 0);
});

test('unknown actions are rejected, not defaulted', async () => {
  const res = await post({ action: 'add-to-members', email: 'stranger@example.com' });
  assert.equal(res.statusCode, 400);
  assert.equal(calls.length, 0);
});

test('every public action maps to exactly its own group, never Members', async () => {
  for (const action of Object.keys(mailerlite.ACTIONS).filter(mailerlite.isPublicAction)) {
    calls = [];
    await post({ action, email: 'a@example.com', groups: [MEMBERS] });
    assert.ok(!sentGroups().includes(MEMBERS), action);
    assert.ok(sentGroups().length <= 1, action);
  }
});

test('signup-nudge unlock_url only accepts a same-site path', async () => {
  await post({ action: 'signup-nudge', email: 'a@example.com', redirect: '//evil.example/phish' });
  assert.equal(upserts()[0].body.fields.unlock_url, 'https://www.glorykidsministry.com/free-bible-lessons.html?unlocked=1');
  calls = [];
  await post({ action: 'signup-nudge', email: 'a@example.com', redirect: '/free-bible-lessons/noah/' });
  assert.equal(upserts()[0].body.fields.unlock_url, 'https://www.glorykidsministry.com/free-bible-lessons/noah/?unlocked=1');
  for (const home of ['/', '/index.html']) {
    calls = [];
    await post({ action: 'signup-nudge', email: 'a@example.com', redirect: home });
    assert.equal(upserts()[0].body.fields.unlock_url, 'https://www.glorykidsministry.com/free-bible-lessons.html?unlocked=1');
  }
});

test('server code can still run membership actions in-process', async () => {
  const r = await mailerlite.upsert('membership-welcome', { email: 'member@example.com', membershipPlan: 'annual', groups: ['x'] });
  assert.equal(r.ok, true);
  assert.deepEqual(sentGroups(), [MEMBERS]);
  const f = upserts()[0].body.fields;
  assert.equal(f.membership_status, 'active');
  assert.equal(f.membership_plan, 'annual');
});

test('invalid email is rejected before any MailerLite call', async () => {
  const res = await post({ action: 'subscribe', email: 'not-an-email' });
  assert.equal(res.statusCode, 400);
  assert.equal(calls.length, 0);
});

test('signup role: known key stored as label in fields.role; unknown key dropped', async () => {
  await post({ action: 'signup-nudge', email: 'a@example.com', name: 'A', role: 'homeschool' });
  assert.equal(upserts()[0].body.fields.role, 'Homeschool parent');
  calls = [];
  await post({ action: 'signup-nudge', email: 'b@example.com', name: 'B', role: '<script>' });
  assert.ok(!('role' in upserts()[0].body.fields));
});
