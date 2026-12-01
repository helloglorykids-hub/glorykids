/* Tests for POST /api/mte-guide. No network, no Firebase:
   fetch is recorded and the Firebase module is stubbed. */
'use strict';
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

process.env.MAILERLITE_API_KEY = 'test-key';
const fbPath = require.resolve(path.join(__dirname, '../../netlify/functions/_lib/firebase.js'));
require.cache[fbPath] = { id: fbPath, filename: fbPath, loaded: true, exports: { db: null, configured: false } };

let calls = [];
let existing = null; // subscriber returned by GET
global.fetch = async (url, opts = {}) => {
  calls.push({ url, method: opts.method, body: opts.body ? JSON.parse(opts.body) : null });
  if (opts.method === 'GET') {
    return existing
      ? { ok: true, status: 200, json: async () => ({ data: existing }) }
      : { ok: false, status: 404, json: async () => ({}) };
  }
  return { ok: true, status: 200, json: async () => ({ data: { id: 'sub-1' } }) };
};

const { handler, _test } = require('../../netlify/functions/mte-guide');
const { GROUP_GUIDE, GROUP_NURTURE } = _test;
const post = body => handler({ httpMethod: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), isBase64Encoded: false });
const valid = (o = {}) => ({ firstName: 'Ann', surname: '', email: 'Ann@Example.com', guide: 'dreamer', marketingConsent: false, website: '', ...o });
const upsert = () => calls.find(c => c.method === 'POST' && c.url.endsWith('/subscribers'));

beforeEach(() => { calls = []; existing = null; });

test('sends ONLY name, surname, email, guide_requested and marketing_consent', async () => {
  const res = await post(valid({ surname: 'Smith', marketingConsent: true }));
  assert.equal(res.statusCode, 200);
  const b = upsert().body;
  assert.deepEqual(Object.keys(b).sort(), ['email', 'fields', 'groups']);
  assert.equal(b.email, 'ann@example.com');
  assert.deepEqual(b.fields, { name: 'Ann', last_name: 'Smith', guide_requested: 'dreamer', marketing_consent: 'yes' });
  assert.deepEqual(b.groups, [GROUP_GUIDE, GROUP_NURTURE]);
});

test('child data or quiz data in the body is rejected, and nothing is sent', async () => {
  for (const extra of [{ answers: { a: 3 } }, { age: '6-8' }, { nickname: 'Sam' }, { scores: [1] }, { result: 'single' }, { groups: ['x'] }]) {
    calls = [];
    const res = await post(valid(extra));
    assert.equal(res.statusCode, 400, JSON.stringify(extra));
    assert.equal(calls.length, 0);
  }
});

test('new subscriber without the box ticked: consent "no", Guide group only', async () => {
  await post(valid());
  const b = upsert().body;
  assert.equal(b.fields.marketing_consent, 'no');
  assert.deepEqual(b.groups, [GROUP_GUIDE]);
  assert.ok(!('last_name' in b.fields), 'empty surname is not sent');
});

test('existing subscriber, box unticked: consent and Nurture are never downgraded', async () => {
  existing = { id: 'sub-9', groups: [{ id: GROUP_NURTURE }], fields: { marketing_consent: 'yes' } };
  await post(valid());
  const b = upsert().body;
  assert.ok(!('marketing_consent' in b.fields));
  assert.deepEqual(b.groups, [GROUP_GUIDE]);
  assert.ok(!calls.some(c => c.method === 'DELETE' && c.url.includes(GROUP_NURTURE)), 'never leaves Nurture');
});

test('already in Guide Delivered: leaves and re-joins so the automation fires again', async () => {
  existing = { id: 'sub-9', groups: [{ id: GROUP_GUIDE }] };
  await post(valid({ guide: 'wonderer' }));
  const del = calls.findIndex(c => c.method === 'DELETE' && c.url.endsWith(`/subscribers/sub-9/groups/${GROUP_GUIDE}`));
  const up = calls.findIndex(c => c.method === 'POST');
  assert.ok(del > -1 && up > del);
  assert.equal(upsert().body.fields.guide_requested, 'wonderer');
});

test('validation errors name the failing fields', async () => {
  const res = await post(valid({ firstName: '  ', email: 'nope', guide: 'astronaut' }));
  assert.equal(res.statusCode, 400);
  assert.deepEqual(JSON.parse(res.body).fields.sort(), ['email', 'firstName', 'guide']);
  assert.equal(calls.length, 0);
});

test('honeypot filled: pretends success, sends nothing', async () => {
  const res = await post(valid({ website: 'http://spam' }));
  assert.equal(res.statusCode, 200);
  assert.equal(calls.length, 0);
});

test('MailerLite failure → 502 so the page can show the retry message', async () => {
  const orig = global.fetch;
  global.fetch = async (u, o) => (o.method === 'GET' ? { ok: false, status: 404, json: async () => ({}) } : { ok: false, status: 500, json: async () => ({}) });
  const res = await post(valid());
  global.fetch = orig;
  assert.equal(res.statusCode, 502);
});
