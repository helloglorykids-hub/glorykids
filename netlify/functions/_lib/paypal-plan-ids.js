/* PayPal Billing Plan IDs — not secret (they're already public in every
   checkout button's page source), so hardcoded here rather than stored as
   env vars, which count toward AWS Lambda's 4KB-per-function limit.
   Used by both paypal-subscription-start.js (renders the button) and
   paypal-subscription-confirm.js (verifies the approved subscription
   actually belongs to the plan the user started checkout for). */
'use strict';

// Individual Annual plan removed 2026-09-29 — the business wants monthly
// income, not an annual lump sum (also, the original annual plan was
// separately found to be misconfigured with a fixed 1 billing cycle,
// silently EXPIRING after each member's first payment instead of
// recurring — that would have needed its own new plan either way).
// Church Annual plan removed 2026-10-08, same reasoning.
//
// Church pricing changed 2026-10-08 to $59/mo base + $20/mo per extra
// location (was $79 + $49) — new plan created on PayPal with tiered
// pricing (tier 1: qty 1 @ $59; tier 2: qty 2+ @ $20/unit) so the total
// comes out to $59/$79/$99/$119/$139 for 1-5 locations, scaling the same
// way beyond that. Old $79-tier plan ID retired 2026-10-08.
const MONTHLY = 'P-5HJ38241B3561884DNKUWMCA';
const CHURCH = 'P-1SD13426PP891502SNLD2S3Q';

// Every plan key paypal-subscription-start.js accepts MUST have an entry
// here, aliases included: paypal-subscription-confirm.js looks up the
// expected PayPal plan by the subscription's planKey, and a missing alias
// made every paid "individual_monthly" checkout (this-month.html) fail
// confirmation and sit at status:'pending' (fixed 2026-12-15).
module.exports = {
  monthly: MONTHLY,
  individual_monthly: MONTHLY,
  church: CHURCH,
  church_monthly: CHURCH,

  // Church ANNUAL billing (incl. the limited-time Founding rate) — added for
  // the $499/yr church license + $399/yr founding offer. These Plan IDs
  // don't exist yet: an annual PayPal Billing Plan has to be created in the
  // PayPal dashboard first (see config/pricing.js for the prices/dates to
  // use), then its ID set as these Netlify env vars. Until that's done,
  // paypal-subscription-start.js below returns a clear "being set up" error
  // for these two plan keys instead of charging the wrong amount.
  church_annual: process.env.PAYPAL_PLAN_CHURCH_ANNUAL || null,
  church_annual_founding: process.env.PAYPAL_PLAN_CHURCH_ANNUAL_FOUNDING || null
};
