/* POST /api/admin-action   Header: Authorization: Bearer <admin's Firebase ID token>
   Things the Admin Panel can't do from the browser: sending email, and changes
   that touch more than one record.

   { action:'reply', id, text, kind? }   answer a message (or kind:'form') by email and close it
   { action:'remind', subId }            payment didn't go through
   { action:'nudge', subId }             started to join, didn't pay
   { action:'resend', orderId }          send the download links again
   { action:'set-plan', uid, plan, status? }  free | glory_kids | church
   { action:'popup-stats' }              how often each website popup was seen and used
   { action:'delete-user', uid } */
'use strict';
const { admin, db, configured, FieldValue } = require('./_lib/firebase');
const { json, parseBody } = require('./_lib/http');
const { trySendMail } = require('./_lib/notify');
const { sign } = require('./_lib/tokens');
const { mail, button, removeAccount } = require('./member');

const SITE = process.env.SITE_ORIGIN || 'https://www.glorykidsministry.com';
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const first = n => String(n || '').trim().split(/\s+/)[0] || 'there';
const paras = t => esc(t).split(/\n{2,}/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
const NOT_SENT = 'The email didn’t go out. Check the Gmail settings in Netlify, then try again.';

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'POST only' });
  if (!configured || !db) return json(503, { error: 'Unavailable. Please try again shortly.' });
  const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return json(401, { error: 'Please log in.' });
  let me;
  try { me = await admin.auth().verifyIdToken(token); } catch (e) { return json(401, { error: 'Please log in again.' }); }
  const caller = (await db.collection('users').doc(me.uid).get()).data();
  if (!caller || caller.isAdmin !== true) return json(403, { error: 'Admins only.' });

  const { json: b } = parseBody(event);
  const now = Date.now();
  const get = async (col, id) => { const s = id ? await db.collection(col).doc(String(id)).get() : null; return s && s.exists ? { id: s.id, ref: s.ref, ...s.data() } : null; };
  const send = (to, subject, text, html) => trySendMail({ to, subject, text, html: mail(html), fromName: 'Jandré from Glory Kids' });

  if (b.action === 'popup-stats') {
    const snap = await db.collection('popupStats').get(), stats = {};
    snap.docs.forEach(d => { stats[d.id] = { shown: d.data().shown || 0, used: d.data().used || 0 }; });
    return json(200, { stats });
  }

  if (b.action === 'chat-stats') {
    const since = new Date(now - 30 * 86400000).toISOString().slice(0, 10), t = { answers: 0, backup: 0, messages: 0 };
    (await db.collection('chatStats').get()).docs.forEach(d => { if (d.id >= since) Object.keys(t).forEach(k => { t[k] += d.data()[k] || 0; }); });
    const asked = (await db.collection('chatQuestions').orderBy('at', 'desc').limit(30).get()).docs.map(d => ({ id: d.id, q: d.data().q, at: d.data().at }));
    return json(200, { ...t, asked: asked.sort((x, y) => y.at - x.at), ai: !!process.env.ANTHROPIC_API_KEY });
  }
  if (b.action === 'chat-seen') {
    const q = await get('chatQuestions', b.id); if (q) await q.ref.delete();
    return json(200, { ok: true });
  }

  if (b.action === 'reply') {
    const form = b.kind === 'form', t = await get(form ? 'formSubmissions' : 'tickets', b.id), text = String(b.text || '').trim().slice(0, 8000);
    if (t && form) { const d = t.data || {}; t.email = d.email; t.message = d.message || 'Your form'; }
    if (!t) return json(404, { error: 'That message no longer exists.' });
    if (!text) return json(400, { error: 'Write your reply first.' });
    if (!t.email) return json(400, { error: 'They didn’t leave an email address.' });
    const quote = `<blockquote style="margin:26px 0 0;padding-left:16px;border-left:4px solid #FFB000;color:#4a526b">${esc(t.message).replace(/\n/g, '<br>')}</blockquote>`;
    if (!(await send(t.email, 'Re: ' + (t.topic || 'your message to Glory Kids'), `${text}\n\n---\nYou wrote:\n${t.message}`, paras(text) + quote))) return json(502, { error: NOT_SENT });
    await t.ref.set({ replies: FieldValue.arrayUnion({ from: 'glory-kids', text, at: now }), ...(form ? { read: true } : { status: 'resolved' }), updatedAt: now }, { merge: true });
    return json(200, { ok: true });
  }

  if (b.action === 'remind' || b.action === 'nudge') {
    const s = await get('subscriptions', b.subId);
    if (!s || !s.email) return json(404, { error: 'That membership no longer exists.' });
    const late = b.action === 'remind';
    if (s.status !== (late ? 'past_due' : 'pending')) return json(409, { error: 'This has already been sorted out.' });
    const church = s.plan === 'church', url = late ? 'https://www.paypal.com/myaccount/autopay/' : `${SITE}/${church ? 'church.html' : 'glory-kids-curriculum.html'}#pricing`;
    const lines = late
      ? [`Hi ${first(s.name)},`, 'PayPal couldn’t take your last Glory Kids payment. This usually means a card has expired.', 'Please check your payment method in PayPal so you keep your lessons.']
      : [`Hi ${first(s.name)},`, 'You started to join Glory Kids, but the payment wasn’t finished. You haven’t been charged.', 'If something went wrong, just reply and I’ll help. If you’re ready, you can pick up where you left off.'];
    const label = late ? 'Check my payment in PayPal' : 'Finish joining';
    if (!(await send(s.email, late ? 'Your Glory Kids payment didn’t go through' : 'Can I help you finish joining?', lines.join('\n\n') + `\n\n${label}: ${url}\n\nJandré`, lines.map(l => `<p>${esc(l)}</p>`).join('') + button(url, label) + '<p>Jandré</p>'))) return json(502, { error: NOT_SENT });
    await s.ref.set({ [late ? 'remindedAt' : 'nudgedAt']: now }, { merge: true });
    return json(200, { ok: true });
  }

  if (b.action === 'resend') {
    const o = await get('orders', b.orderId);
    if (!o) return json(404, { error: 'That order no longer exists.' });
    if (o.status !== 'paid') return json(409, { error: 'This order hasn’t been paid.' });
    const links = (o.items || []).map(i => ({ t: i.title, u: `${SITE}/api/download?token=${encodeURIComponent(sign({ orderId: o.id, productId: i.productId }, 7 * 86400000))}` }));
    if (!(await send(o.buyerEmail, 'Your Glory Kids downloads', `Here are your downloads again:\n\n${links.map(l => l.t + ': ' + l.u).join('\n')}\n\nThe links work for 7 days.`,
      '<p>Here are your downloads again.</p>' + links.map(l => button(l.u, l.t)).join('') + '<p>The links work for 7 days.</p>'))) return json(502, { error: NOT_SENT });
    await o.ref.set({ resentAt: now }, { merge: true });
    return json(200, { ok: true });
  }

  if (b.action === 'set-plan') {
    const u = await get('users', b.uid), status = ['active', 'paused', 'cancelled'].includes(b.status) ? b.status : 'active';
    if (!u) return json(404, { error: 'That account no longer exists.' });
    if (!['free', 'glory_kids', 'church'].includes(b.plan)) return json(400, { error: 'Choose a plan.' });
    const church = b.plan === 'church', org = await get('orgs', u.id);
    // Ending access by hand is immediate: accessEndsAt in the past, not "cancelled but still paid up".
    await u.ref.set({ plan: b.plan, planStatus: b.plan === 'free' ? 'active' : status, accessEndsAt: status === 'cancelled' ? now : FieldValue.delete(), pastDueSince: FieldValue.delete(),
      ...(church ? { orgId: u.id, isOrgOwner: true } : org ? { orgId: FieldValue.delete(), isOrgOwner: false } : {}) }, { merge: true });
    if (church) {
      await db.collection('orgs').doc(u.id).set({ ownerUid: u.id, ownerEmail: u.email, orgName: (org && org.orgName) || u.orgName || '', plan: (org && org.plan) || 'church', planStatus: status, accessEndsAt: status === 'cancelled' ? now : FieldValue.delete(),
        locations: (org && org.locations) || 1, seatLimit: 999999, updatedAt: now, ...(org ? {} : { memberEmails: [], createdAt: now }) }, { merge: true });
    } else if (org) await org.ref.set({ planStatus: 'cancelled', accessEndsAt: now, updatedAt: now }, { merge: true });
    return json(200, { ok: true });
  }

  if (b.action === 'delete-user') {
    const u = await get('users', b.uid);
    if (!u) return json(404, { error: 'That account no longer exists.' });
    if (u.id === me.uid) return json(400, { error: 'You can’t delete your own account here.' });
    const subs = await db.collection('subscriptions').where('uid', '==', u.id).get();
    if (subs.docs.some(d => ['active', 'past_due'].includes(d.data().status) && (d.data().ppSubscriptionId || d.data().pfToken))) return json(409, { error: 'Cancel their membership first, so PayPal stops charging them.' });
    await removeAccount(u.id, String(u.email || '').toLowerCase());
    return json(200, { ok: true });
  }

  return json(400, { error: 'Unknown action.' });
};
