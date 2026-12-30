/* Runs every 30 minutes (see netlify.toml). Finds people who started to join
   or buy, didn't finish, and haven't since. One email per person. */
'use strict';
const { db } = require('./_lib/firebase');
const { checkoutAlert, joinLink } = require('./_lib/checkout-alert');

const MIN = 60000, WAIT = 30 * MIN, WINDOW = 24 * 60 * MIN;

async function unfinished(col, now) {
  const { docs } = await db.collection(col).where('createdAt', '>', now - WINDOW).get();
  const all = docs.map(d => ({ id: d.id, ref: d.ref, ...d.data() })), people = new Map();
  const who = r => String(r.email || r.buyerEmail || '').toLowerCase();
  all.forEach(r => { if (who(r)) people.set(who(r), (people.get(who(r)) || []).concat(r)); });
  return [...people].map(([email, tries]) => ({ email, tries: tries.sort((a, b) => b.createdAt - a.createdAt) }))
    // Done, already emailed about, or still busy: leave them alone.
    .filter(p => p.tries.every(t => t.status === 'pending' && !t.alertedAt) && p.tries[0].createdAt <= now - WAIT);
}

async function run(now = Date.now()) {
  let sent = 0;
  for (const p of await unfinished('subscriptions', now)) {
    const t = p.tries[0], u = t.uid ? (await db.collection('users').doc(String(t.uid)).get()).data() || {} : {};
    if (!(['glory_kids', 'church'].includes(u.plan) && u.planStatus === 'active') && await checkoutAlert(db, {
      what: 'Someone started to join but didn’t finish', key: 'unfinished-join|' + p.email, email: p.email, name: t.name || u.displayName, buying: `${t.planKey} membership`,
      detail: `They tried ${p.tries.length === 1 ? 'once' : p.tries.length + ' times'}. No payment has reached us. They may have changed their mind, or something stopped them`,
      next: `Send them this link to finish: ${joinLink(t.planKey)}`
    })) sent++;
    await Promise.all(p.tries.map(x => x.ref.set({ alertedAt: now }, { merge: true })));
  }
  for (const p of await unfinished('orders', now)) {
    const t = p.tries[0];
    if (await checkoutAlert(db, {
      what: 'Someone started a shop order but didn’t pay', key: 'unfinished-order|' + p.email, email: p.email, name: t.buyerName,
      buying: `${(t.items || []).map(i => i.title).join(', ')} ($${t.totalUSD})`,
      detail: `They tried ${p.tries.length === 1 ? 'once' : p.tries.length + ' times'}. No payment has reached us`,
      next: 'Send them the shop link if you’d like to help: https://www.glorykidsministry.com/shop.html'
    })) sent++;
    await Promise.all(p.tries.map(x => x.ref.set({ alertedAt: now }, { merge: true })));
  }
  return sent;
}

exports.run = run;
exports.handler = async () => {
  if (!db) return { statusCode: 200, body: 'no database' };
  try { return { statusCode: 200, body: `emails sent: ${await run()}` }; }
  catch (e) { console.error('checkout-watch failed', e && e.stack); return { statusCode: 500, body: 'failed' }; }
};
