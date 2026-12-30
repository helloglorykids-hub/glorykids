/* POST /api/checkout-alert   Header (optional): Authorization: Bearer <Firebase ID token>
   Body (JSON): { kind, detail?, email?, name?, subId?, orderId?, ppSubscriptionId? }

   The browser reports a problem only it can see (PayPal's window failing, a
   sign-up that broke) and Jandré gets an email. What the browser says is
   never trusted as fact: it changes nothing, and it is limited. */
'use strict';
const { admin, db } = require('./_lib/firebase');
const { json, parseBody } = require('./_lib/http');
const { allow, clientIp } = require('./_lib/rate-limit');
const { checkoutAlert, clean } = require('./_lib/checkout-alert');

const CONTACT = 'Email them to help. Nothing has been charged unless PayPal shows a payment.';
const KINDS = {
  'join-start':   { what: 'Someone couldn’t start joining', next: CONTACT },
  'join-paypal':  { what: 'PayPal stopped someone from joining', next: CONTACT + ' It’s usually the card: the name, address or ZIP code doesn’t match the bank’s.' },
  'join-confirm': { what: 'Someone may have paid but isn’t switched on yet', urgent: true, next: 'Look for them in PayPal. If they paid, open Members in the admin panel and choose “Link payment”.' },
  'shop-start':   { what: 'Someone couldn’t start a shop checkout', next: CONTACT },
  'shop-paypal':  { what: 'PayPal stopped a shop order', next: CONTACT },
  'shop-confirm': { what: 'A shop payment didn’t finish', urgent: true, next: 'Look for them in PayPal. If they paid, open Orders in the admin panel and send their downloads.' },
  'signup':       { what: 'Someone couldn’t create an account', next: 'Email them to help.' },
  'login':        { what: 'Someone can’t sign in', next: 'Send them this page to choose a new password: https://www.glorykidsministry.com/forgot-password.html' }
};

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'POST only' });
  const { json: b } = parseBody(event);
  const kind = b && Object.hasOwn(KINDS, String(b.kind)) ? KINDS[b.kind] : null;
  if (!kind) return json(400, { error: 'Unknown problem.' });
  if (!db) return json(200, { ok: true });
  if (!(await allow(db, { scope: 'alert-ip', key: clientIp(event) || 'none', limit: 6, windowMs: 3600000 })) ||
      !(await allow(db, { scope: 'alert-all', key: 'all', limit: 40, windowMs: 86400000 }))) return json(200, { ok: true });

  let email = clean(b.email, 200).toLowerCase(), name = clean(b.name, 100), buying = '', uid = '';
  const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '');
  if (token) { try { const t = await admin.auth().verifyIdToken(token); uid = t.uid; email = (t.email || email).toLowerCase(); name = t.name || name; } catch (e) {} }

  // Mark the attempt, so the 30-minute check doesn't email about it again.
  const col = b.subId ? 'subscriptions' : b.orderId ? 'orders' : '';
  if (col) {
    try {
      const ref = db.collection(col).doc(clean(b.subId || b.orderId, 80).replace(/\//g, '')), s = await ref.get(), d = s.exists ? s.data() : null;
      if (d && (col === 'orders' ? !d.uid || d.uid === uid : d.uid === uid)) {
        // Already paid: whatever went wrong was put right in the meantime.
        if (d.status === 'active' || d.status === 'paid') return json(200, { ok: true });
        email = d.email || d.buyerEmail || email; name = d.name || d.buyerName || name;
        buying = col === 'orders' ? (d.items || []).map(i => i.title).join(', ') + ` ($${d.totalUSD})` : `${d.planKey} membership`;
        await ref.set({ alertedAt: Date.now() }, { merge: true });
      }
    } catch (e) { console.error('checkout-alert lookup failed', e && e.message); }
  }
  const pp = clean(b.ppSubscriptionId, 40);
  await checkoutAlert(db, { ...kind, email, name, buying, detail: [clean(b.detail, 400), pp && 'PayPal number ' + pp].filter(Boolean).join('. ') });
  return json(200, { ok: true });
};
