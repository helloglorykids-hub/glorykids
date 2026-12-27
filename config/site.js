/* ============================================================
   config/site.js — sitewide toggles and dates that aren't prices.
   See config/pricing.js for all dollar amounts.
   ============================================================ */
(function () {
  window.GK_SITE = {
    // Shown in the "Join N+ children's ministry leaders..." social-proof
    // line. Spec text was "2,100+" — not independently verified against
    // the live MailerLite subscriber count (no API access from here).
    // Jandré: update this number to match Mailerlite → Subscribers.
    emailListCount: 2100
  };
})();
