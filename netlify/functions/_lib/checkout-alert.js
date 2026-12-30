/* Emails Jandré when someone tries to pay or join and can't.
   Best-effort: never throws, and never stands in the way of the checkout.
   The same problem for the same person is only emailed once a day. */
'use strict';
const { allow } = require('./rate-limit');

const SITE = process.env.SITE_ORIGIN || 'https://www.glorykidsministry.com';
const DAY = 86400000;
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n);

/* Straight back to paying, whether or not they are signed in. */
const joinLink = planKey => `${SITE}/login.html?redirect=` +
  encodeURIComponent(`${/^church/.test(planKey || '') ? 'church.html' : 'glory-kids-curriculum.html'}?checkout=1&plan=${/^church/.test(planKey || '') ? 'church' : 'monthly'}`);

/* { what, urgent?, name?, email?, buying?, detail?, next?, key? } → true when an email went out */
async function checkoutAlert(db, a) {
  try {
    const who = clean(a.email, 200) || 'someone we don’t have an email for', what = clean(a.what, 160);
    if (!(await allow(db, { scope: 'checkout-alert', key: a.key || `${who}|${what}`, limit: 1, windowMs: DAY }))) return false;
    const text = [
      what + '.', '',
      a.name && `Name: ${clean(a.name, 100)}`,
      `Email: ${who}`,
      a.buying && `Buying: ${clean(a.buying, 200)}`,
      a.detail && `What we know: ${clean(a.detail, 600)}`,
      '', a.next && clean(a.next, 600), '',
      `Your admin panel: ${SITE}/admin.html`
    ].filter(l => typeof l === 'string').join('\n').replace(/\n{3,}/g, '\n\n');
    return (await require('./notify').notifyAdmin(`${a.urgent ? '🚨 ACT NOW: ' : '⚠️ '}${what} (${who})`, text)) !== false;
  } catch (e) { console.error('checkoutAlert failed', e && e.message); return false; }
}

module.exports = { checkoutAlert, joinLink, clean };
