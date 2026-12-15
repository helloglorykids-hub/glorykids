/* Tests for POST /api/password-reset. No network, no Firebase, no SMTP:
   firebase, notify and rate-limit modules are stubbed. */
'use strict';
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const lib = f => require.resolve(path.join(__dirname, '../../netlify/functions/_lib', f));
const stub = (f, exports) => { const p = lib(f); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };

let users = {};          // email -> user record
let linkCalls = [];
let mails = [];
let sendOk = true;
let rateOk = true;
let configured = true;
const fakeAuth = {
  async getUserByEmail(email) {
    if (users[email]) return users[email];
    const e = new Error('nope'); e.code = 'auth/user-not-found'; throw e;
  },
  async generatePasswordResetLink(email, settings) {
    linkCalls.push({ email, settings });
    return 'https://glorykidsministries-3d279.firebaseapp.com/__/auth/action?mode=resetPassword&oobCode=ABC%2B123&apiKey=k&lang=en';
  }
};
stub('firebase.js', {
  admin: { auth: () => fakeAuth },
  db: {},
  get configured() { return configured; }
});
stub('notify.js', { trySendMail: async m => { mails.push(m); return sendOk; } });
stub('rate-limit.js', { allow: async () => rateOk, clientIp: () => '1.2.3.4' });

const { handler } = require('../../netlify/functions/password-reset');
const post = body => handler({ httpMethod: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), isBase64Encoded: false });

beforeEach(() => {
  users = {}; linkCalls = []; mails = []; sendOk = true; rateOk = true; configured = true;
});

test('existing account: emails a link to our own reset page', async () => {
  users['ann@example.com'] = { email: 'ann@example.com', displayName: 'Ann Smith', providerData: [{ providerId: 'password' }] };
  const res = await post({ email: '  Ann@Example.com ' });
  assert.equal(res.statusCode, 200);
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, 'ann@example.com');
  assert.match(mails[0].subject, /Reset your Glory Kids password/);
  assert.ok(mails[0].html.includes('https://www.glorykidsministry.com/reset-password.html?oobCode=ABC%2B123'));
  assert.ok(!mails[0].html.includes('firebaseapp.com'));
  assert.ok(mails[0].html.includes('Hi Ann,'));
  assert.ok(!/joined with <strong>Google/.test(mails[0].html));
});

test('Google-only account gets the "continue with Google" note', async () => {
  users['g@example.com'] = { email: 'g@example.com', providerData: [{ providerId: 'google.com' }] };
  await post({ email: 'g@example.com' });
  assert.match(mails[0].html, /joined with <strong>Google/);
});

test('unknown address: same 200 response, "no account" email', async () => {
  const res = await post({ email: 'who@example.com' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(JSON.parse(res.body), { ok: true });
  assert.equal(linkCalls.length, 0);
  assert.match(mails[0].subject, /no account found/);
});

test('disabled account: 200, nothing sent', async () => {
  users['d@example.com'] = { email: 'd@example.com', disabled: true, providerData: [] };
  const res = await post({ email: 'd@example.com' });
  assert.equal(res.statusCode, 200);
  assert.equal(mails.length, 0);
});

test('SMTP failure tells the browser to fall back to Firebase', async () => {
  users['ann@example.com'] = { email: 'ann@example.com', providerData: [] };
  sendOk = false;
  const res = await post({ email: 'ann@example.com' });
  assert.equal(res.statusCode, 503);
  assert.deepEqual(JSON.parse(res.body), { fallback: true });
});

test('no service account configured → fallback', async () => {
  configured = false;
  const res = await post({ email: 'ann@example.com' });
  assert.equal(res.statusCode, 503);
});

test('invalid email → 400, rate limited → 429, honeypot → silent 200', async () => {
  assert.equal((await post({ email: 'nope' })).statusCode, 400);
  rateOk = false;
  assert.equal((await post({ email: 'a@b.co' })).statusCode, 429);
  rateOk = true;
  const hp = await post({ email: 'a@b.co', _hp: 'x' });
  assert.equal(hp.statusCode, 200);
  assert.equal(mails.length, 0);
});

test('HTML-escapes the address in the no-account email', async () => {
  await post({ email: '"<b>"@x.co' });
  assert.ok(!mails[0].html.includes('<b>"@x.co'));
});

test('email HTML declares utf-8 so special characters render', async () => {
  users['ann@example.com'] = { email: 'ann@example.com', providerData: [] };
  await post({ email: 'ann@example.com' });
  assert.match(mails[0].html, /<meta charset="utf-8">/);
});
