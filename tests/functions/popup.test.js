'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..', '..');
const src = fs.readFileSync(path.join(root, 'popup.js'), 'utf8');
const ctx = { window: {}, URLSearchParams };
vm.runInNewContext(src, ctx);
const P = ctx.window.GKPopup;
const list = x => JSON.parse(JSON.stringify(x));

test('popup: only the free lessons one is on to begin with, it can be switched off, and saved words win', () => {
  const d = P.settings(undefined);
  assert.equal(d.on, true);
  assert.deepEqual(list(Object.keys(d.items).filter(k => d.items[k].on)), ['lessons']);
  assert.equal(d.items.lessons.look, 'book');
  assert.equal(P.settings({ on: false }).on, false);
  const s = P.settings({ on: true, days: 7, items: { quiz: { on: true, title: 'Mine' } } });
  assert.equal(s.on, true); assert.equal(s.days, 7);
  assert.equal(s.items.quiz.title, 'Mine');
  assert.equal(s.items.quiz.button, 'Take the free quiz');
});

test('popup: never on checkout, sign-in, member, admin, quiz or policy pages', () => {
  ['/checkout.html', '/login.html', '/signup.html', '/dashboard.html', '/admin.html', '/admin-login.html', '/forgot-password.html', '/reset-password.html', '/shop-thankyou.html', '/made-to-encounter/', '/made-to-encounter/quiz/', '/privacy-policy.html', '/refund-policy.html', '/404.html', '/contact.html']
    .forEach(p => assert.equal(P.place(p), '', p));
});

test('popup: knows which page it is on', () => {
  assert.deepEqual(list(['/', '/index.html', '/free-bible-lessons.html', '/free-bible-lessons/noah/', '/blog.html', '/blog/kidmin/x/', '/blog/parents/x/', '/church.html', '/shop.html', '/pack/x/', '/docs/new-site/church.html'].map(P.place)),
    ['home', 'home', 'lessons', 'lessons', 'articles', 'articles', 'parents', 'church', 'shop', 'shop', 'church']);
});

test('popup: the specific offer comes before the free lessons', () => {
  const s = P.settings({ on: true, items: { quiz: { on: true } } });
  assert.equal(P.pick(s, 'parents').id, 'quiz');
  assert.equal(P.pick(s, 'home').id, 'lessons');
  assert.equal(P.pick(s, 'church'), null);
  assert.equal(P.pick(P.settings({ on: true, items: { own: { on: true }, lessons: { on: false } } }), 'home'), null, 'an empty message never shows');
});

test('popup: button links can only be pages or web addresses', () => {
  assert.equal(P.safe('javascript:alert(1)'), '');
  assert.equal(P.safe('//evil.example'), '');
  assert.equal(P.safe('/shop.html'), '/shop.html');
  assert.equal(P.safe('shop.html'), '/shop.html');
});

test('popup-hit: only counts known popups, and stores totals only', async () => {
  const writes = [];
  const stub = (f, exports) => { const id = require.resolve(path.join(root, 'netlify/functions/_lib', f)); const old = require.cache[id]; require.cache[id] = { id, filename: id, loaded: true, exports }; return () => { old ? require.cache[id] = old : delete require.cache[id]; }; };
  const undo = [stub('firebase', { db: { collection: c => ({ doc: d => ({ set: async v => writes.push([c, d, v]) }) }) }, FieldValue: { increment: n => ({ inc: n }) } }), stub('rate-limit', { allow: async () => true, clientIp: () => '' })];
  const file = require.resolve(path.join(root, 'netlify/functions/popup-hit.js')); delete require.cache[file];
  try {
    const { handler } = require(file), post = b => handler({ httpMethod: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
    assert.equal((await post({ id: 'nope', what: 'shown' })).statusCode, 400);
    assert.equal((await post({ id: 'quiz', what: 'x' })).statusCode, 400);
    assert.equal((await post({ id: 'quiz', what: 'shown', email: 'a@b.co' })).statusCode, 200);
    assert.equal(writes.length, 1);
    assert.deepEqual(writes[0].slice(0, 2), ['popupStats', 'quiz']);
    assert.deepEqual(Object.keys(writes[0][2]).sort(), ['shown', 'updatedAt']);
  } finally { undo.forEach(f => f()); delete require.cache[file]; }
});
