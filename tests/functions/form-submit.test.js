/* Newsletter signups must reach the welcome funnel with a working lesson link. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

test('newsletter signup joins the Signup Nudge group with a link, name and role', async () => {
  process.env.MAILERLITE_API_KEY = 'k';
  process.env.MAILERLITE_GROUP_SIGNUP_NUDGE = 'nudge-id';
  const calls = [];
  const realFetch = global.fetch;
  global.fetch = async (url, opts) => {
    calls.push({ url: String(url), method: opts.method, body: opts.body && JSON.parse(opts.body) });
    return { ok: opts.method === 'POST', status: opts.method === 'POST' ? 200 : 404, json: async () => ({ data: { id: '1' } }) };
  };
  try {
    const { handler } = require('../../netlify/functions/form-submit.js');
    const r = await handler({
      httpMethod: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ formId: 'newsletter', newsletter: true, data: { firstName: 'Ann', lastName: 'Lee', email: 'A@Example.com', role: 'volunteer' } })
    });
    assert.equal(r.statusCode, 200);
    const post = calls.find(c => c.method === 'POST');
    assert.equal(post.body.email, 'a@example.com');
    assert.deepEqual(post.body.groups, ['nudge-id']);
    assert.equal(post.body.fields.unlock_url, 'https://www.glorykidsministry.com/free-bible-lessons.html?unlocked=1');
    assert.equal(post.body.fields.name, 'Ann');
    assert.equal(post.body.fields.last_name, 'Lee');
    assert.equal(post.body.fields.role, 'Sunday School teacher / volunteer');
  } finally { global.fetch = realFetch; }
});
