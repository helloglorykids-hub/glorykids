/* MailerLite subscriber writes, shared by the public /api/mailerlite endpoint
   and by server-side code (PayPal fulfilment, form-submit).

   Security: every action has a FIXED group and a FIXED set of fields decided
   here on the server. Nothing a browser sends can choose a group or set an
   arbitrary field. Privileged actions (purchase / membership-*) are marked
   `internal` — the public endpoint refuses them, so only server code that
   requires this module directly can trigger them.

   Uses MailerLite API v2 (connect.mailerlite.com). */
'use strict';

const API = 'https://connect.mailerlite.com/api';
const SITE_ORIGIN = 'https://www.glorykidsministry.com';

// Group IDs are not secret — safe to ship as defaults; override via env if needed.
const env = (k, d = '') => process.env[k] || d;
const groups = () => {
  const customers = env('MAILERLITE_GROUP_CUSTOMERS');
  return {
    newsletter: env('MAILERLITE_GROUP_NEWSLETTER'),
    customers,
    freeLessons: env('MAILERLITE_GROUP_FREE_LESSONS', '197057173518288504'),
    waitlist: env('MAILERLITE_GROUP_WAITLIST', '190369688509744308'),
    signupNudge: env('MAILERLITE_GROUP_SIGNUP_NUDGE'), // no default: create in MailerLite + set env
    bookWaitlist: env('MAILERLITE_GROUP_BOOK_WAITLIST', '204317793765557799'),
    members: env('MAILERLITE_GROUP_MEMBERS', customers),
  };
};

/* The allowlist. `group` picks from groups(); `checkAlready` reports whether the
   email was already in that group; `internal` = server-only. */
const ACTIONS = Object.freeze({
  'subscribe':                 { group: 'newsletter' },
  'free-lessons':              { group: 'freeLessons', checkAlready: true },
  'waitlist':                  { group: 'waitlist', checkAlready: true },
  'signup-nudge':              { group: 'signupNudge', checkAlready: true },
  'book-waitlist':             { group: 'bookWaitlist' },
  'purchase':                  { group: 'customers', internal: true },
  'membership-welcome':        { group: 'members', internal: true, membership: 'active' },
  'membership-payment-failed': { group: 'members', internal: true, membership: 'payment_failed' },
  'membership-cancelled':      { group: 'members', internal: true, membership: 'cancelled' },
});

/* Who signed up — the "I am a…" dropdown on every opt-in form. Keys come from
   the browser; only these keys are accepted, and MailerLite stores the label
   in the custom field `role`. Keep in sync with ROLE_OPTIONS in gk-forms.js. */
const ROLES = Object.freeze({
  parent: 'Parent or grandparent',
  homeschool: 'Homeschool parent',
  church_leader: "Children's pastor / ministry leader",
  volunteer: 'Sunday School teacher / volunteer',
  school: 'Christian school teacher',
  other: 'Other'
});
const roleLabel = r => (Object.hasOwn(ROLES, String(r || '')) ? ROLES[r] : '');

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const isPublicAction = a => Object.hasOwn(ACTIONS, a) && !ACTIONS[a].internal;
const isKnownAction = a => Object.hasOwn(ACTIONS, a);

async function ml(path, method, body) {
  const res = await fetch(API + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${process.env.MAILERLITE_API_KEY}`
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

/* True if the subscriber already exists AND is already in `groupId`. */
async function alreadyInGroup(email, groupId) {
  if (!groupId) return false;
  const r = await ml('/subscribers/' + encodeURIComponent(email), 'GET');
  if (!r.ok || !r.data || !r.data.data) return false;
  const g = r.data.data.groups || [];
  return g.some((item) => String(item && item.id ? item.id : item) === String(groupId));
}

/* A same-site path only ("/x/y"), never "//host" or a full URL. */
const safePath = p => (typeof p === 'string' && /^\/(?!\/)[\w\-./%]*$/.test(p) && p.length <= 300 ? p : '');

/**
 * Upsert a subscriber for one allowlisted action.
 * input: { email, name?, lastName?, source?, redirect?, membershipPlan? } — any other key is ignored.
 * Returns { ok, status?, already, id?, error? }.
 */
async function upsert(action, input = {}) {
  if (!isKnownAction(action)) return { ok: false, status: 400, error: 'unknown action' };
  if (!process.env.MAILERLITE_API_KEY) return { ok: true, skipped: 'MAILERLITE_API_KEY not set', already: false };

  const email = String(input.email || '').toLowerCase().trim();
  if (!EMAIL_RE.test(email) || email.length > 254) return { ok: false, status: 400, error: 'valid email required' };

  const def = ACTIONS[action];
  const groupId = groups()[def.group];

  const fields = {};
  if (input.name) fields.name = String(input.name).slice(0, 100);
  if (input.lastName) fields.last_name = String(input.lastName).trim().slice(0, 100);
  if (input.source) fields.opt_in_source = String(input.source).slice(0, 250);
  if (roleLabel(input.role)) fields.role = roleLabel(input.role);
  if (action === 'signup-nudge') {
    // Signing up on the homepage means "show me the lessons", so send those to
    // the library. ?unlocked=1 lets free-library.js skip the form when the email
    // is opened on a different device.
    const path = safePath(input.redirect);
    const isHome = path === '/' || path === '/index.html';
    fields.unlock_url = SITE_ORIGIN + (path && !isHome ? path : '/free-bible-lessons.html') + '?unlocked=1';
  }
  if (def.membership) {
    fields.membership_status = def.membership;
    fields.membership_event_at = new Date().toISOString();
    if (input.membershipPlan) fields.membership_plan = String(input.membershipPlan).slice(0, 40);
  }

  const already = def.checkAlready ? await alreadyInGroup(email, groupId) : false;

  const payload = { email, fields, status: 'active' };
  if (groupId) payload.groups = [groupId];

  // upsert subscriber (also (re)assigns groups → fires MailerLite automations)
  let r = await ml('/subscribers', 'POST', payload);
  // If the MailerLite account has no `role` custom field yet, never lose the
  // signup over it: retry once without the role.
  if (!r.ok && r.status === 422 && fields.role) {
    delete fields.role;
    r = await ml('/subscribers', 'POST', payload);
  }
  if (!r.ok) {
    console.error('mailerlite upsert failed', action, r.status);
    return { ok: false, status: r.status, already };
  }
  return { ok: true, already, id: r.data && r.data.data && r.data.data.id };
}

module.exports = { ACTIONS, ROLES, roleLabel, upsert, isPublicAction, isKnownAction, safePath };
