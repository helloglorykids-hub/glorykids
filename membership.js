/* ============================================================
   membership.js — Glory Kids Membership: waitlist + checkout
   ============================================================
   Two modes, controlled by MEMBERSHIP_LIVE below:

   • Waitlist mode (pre-launch, default): every plan button opens a
     modal that captures an email into the MailerLite "Membership
     Waitlist" group (via the same /api/mailerlite the rest of the
     site uses).

   • Checkout mode: plan buttons start a real PayPal Subscriptions
     billing plan, rendered as a PayPal button INSIDE the modal (not
     a redirect — PayPal Subscriptions are created client-side via
     their JS SDK). Signed-out visitors are sent to sign up first,
     then bounced back here to finish.

   TO GO LIVE:
     1. set  MEMBERSHIP_LIVE = true   (below)
     2. set Netlify env  MEMBERSHIP_LIVE = true, PAYPAL_CLIENT_ID,
        PAYPAL_CLIENT_SECRET, PAYPAL_PLAN_MONTHLY, PAYPAL_PLAN_ANNUAL
   Test the real flow anytime before launch with  ?checkout=1
   (admins can always run checkout regardless of the flag).
   ============================================================ */
(function () {
  'use strict';

  var MEMBERSHIP_LIVE = true;
  var forceCheckout = /[?&]checkout=1\b/.test(location.search);
  var LIVE = MEMBERSHIP_LIVE || forceCheckout;

  var PLAN_LABEL = {
    monthly: 'Monthly', individual_monthly: 'Monthly',
    church: 'Church Monthly', church_monthly: 'Church Monthly',
    church_annual: 'Church Annual', church_annual_founding: 'Church Annual (Founding Rate)'
  };
  var CHURCH_PLANS = { church: 1, church_monthly: 1, church_annual: 1, church_annual_founding: 1 };
  var isChurchPlan = function (p) { return !!CHURCH_PLANS[p]; };
  var CHURCH_PLAN_COPY = {
    church: '$59/month includes one church location with full team access. Extra locations are +$20/mo each.',
    church_monthly: '$59/month includes one church location with full team access. Extra locations are +$20/mo each.',
    church_annual: '$499/year (about $41/month) includes one church location with full team access. Extra locations are +$199/year each.',
    church_annual_founding: '$399/year (locked for 2 years) includes one church location with full team access — a limited-time Founding Church rate. Extra locations are +$199/year each.'
  };

  /* ---------- tiny modal ---------------------------------------------- */
  function injectStyles() {
    if (document.getElementById('gk-mem-styles')) return;
    var s = document.createElement('style');
    s.id = 'gk-mem-styles';
    s.textContent = [
      '.gk-mem-ov{position:fixed;inset:0;background:rgba(10,12,16,.72);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:1.25rem;z-index:9999;opacity:0;visibility:hidden;transition:opacity .2s}',
      '.gk-mem-ov.open{opacity:1;visibility:visible}',
      '.gk-mem-modal{background:#FFF9ED;color:#06245A;border-radius:20px;max-height:calc(100dvh - 32px);overflow:auto;max-width:460px;width:100%;padding:1.75rem;box-shadow:0 30px 80px rgba(0,0,0,.4);transform:translateY(12px);transition:transform .2s}',
      '.gk-mem-ov.open .gk-mem-modal{transform:none}',
      '.gk-mem-modal h3{font:800 1.6rem/1.15 Fraunces,Georgia,serif;margin:0 0 .4rem;color:#06245A;-webkit-text-fill-color:#06245A;background:none}',
      '.gk-mem-modal p{font:500 1.03rem/1.55 Figtree,system-ui,sans-serif;color:#06245A;margin:0 0 1.1rem}',
      '.gk-mem-modal p strong{color:#06245A}',
      '.gk-mem-modal label{display:block;font:700 1rem Figtree,system-ui,sans-serif;margin:0 0 .35rem;color:#06245A}',
      '.gk-mem-modal input{width:100%;padding:.7rem .85rem;border:2px solid rgba(6,36,90,.32);border-radius:12px;font:600 1.03rem Figtree,system-ui,sans-serif;margin-bottom:.85rem;color:#06245A;background:#fff}',
      '.gk-mem-modal input:focus{outline:none;border-color:#66249A;box-shadow:0 0 0 3px rgba(102,36,154,.12)}',
      '.gk-mem-btn{width:100%;border:0;border-radius:99px;min-height:52px;padding:.85rem 1rem;font:800 1.08rem Fraunces,Georgia,serif;color:#17191C;background:#FF4B32;cursor:pointer}',
      '.gk-mem-btn:disabled{opacity:.6;cursor:not-allowed}',
      '.gk-mem-x{position:absolute;top:.6rem;right:.9rem;background:none;border:0;font-size:1.4rem;color:#4a526b;cursor:pointer;line-height:1}',
      '.gk-mem-note{font:600 1rem/1.5 Figtree,system-ui,sans-serif;padding:1rem;border-radius:12px;background:#e7f6ec;color:#1b7a3d}',
      '.gk-mem-err{color:#c0392b;font:600 .97rem Figtree,system-ui,sans-serif;margin:-.4rem 0 .7rem;display:none}'
    ].join('');
    document.head.appendChild(s);
  }

  var ov;
  function buildModal() {
    injectStyles();
    ov = document.createElement('div');
    ov.className = 'gk-mem-ov';
    ov.innerHTML =
      '<div class="gk-mem-modal" style="position:relative">' +
      '<button class="gk-mem-x" aria-label="Close">&times;</button>' +
      '<div class="gk-mem-body"></div>' +
      '</div>';
    document.body.appendChild(ov);
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    ov.querySelector('.gk-mem-x').addEventListener('click', close);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  }
  function open() { if (!ov) buildModal(); ov.classList.add('open'); }
  function close() { if (ov) ov.classList.remove('open'); }
  function body() { return ov.querySelector('.gk-mem-body'); }

  /* ---------- waitlist ----------------------------------------------- */
  var WAIT_FLAG = 'gk_waitlist_optin';
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  function showWaitlist(plan) {
    open();
    if (lsGet(WAIT_FLAG)) {
      body().innerHTML = '<div class="gk-mem-note">You’re already on the waitlist — we’ll email you the moment Glory Kids Membership opens.</div>';
      return;
    }
    var planNote = plan && PLAN_LABEL[plan] ? ' (' + PLAN_LABEL[plan] + ' plan)' : '';
    body().innerHTML =
      '<h3>Join the waitlist</h3>' +
      '<p>Glory Kids Membership opens <strong>September 15, 2026</strong>' + planNote + '. Add your email and we’ll let you know the moment it’s live.</p>' +
      '<div class="gk-mem-err" id="gk-mem-err"></div>' +
      '<label for="gk-mem-name">Your name <span style="font-weight:400;color:#4a526b">(optional)</span></label>' +
      '<input id="gk-mem-name" type="text" autocomplete="name" placeholder="First name">' +
      '<label for="gk-mem-email">Email</label>' +
      '<input id="gk-mem-email" type="email" required autocomplete="email" placeholder="you@example.com">' +
      '<button class="gk-mem-btn" id="gk-mem-go">Notify me at launch</button>';

    var go = body().querySelector('#gk-mem-go');
    go.addEventListener('click', function () {
      var email = (body().querySelector('#gk-mem-email').value || '').trim();
      var name = (body().querySelector('#gk-mem-name').value || '').trim();
      var err = body().querySelector('#gk-mem-err');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        err.textContent = 'Please enter a valid email address.'; err.style.display = 'block'; return;
      }
      err.style.display = 'none';
      go.disabled = true; go.textContent = 'Adding you…';
      // Goes through form-submit so there's a durable record in the admin
      // inbox even if MailerLite is momentarily unavailable; it also fires
      // the MailerLite "Membership Waitlist" group + automation.
      fetch('/api/form-submit', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ formId: 'waitlist', data: { email: email, name: name }, pageUrl: location.href })
      }).then(function (r) { return r.json().catch(function () { return {}; }); })
        .then(function (res) {
          if (res && (res.ok || res.already || res.id)) {
            lsSet(WAIT_FLAG, '1');
            body().innerHTML = '<div class="gk-mem-note">' +
              (res.already
                ? 'You’re already on the waitlist — hang tight, we’ll be in touch soon.'
                : 'You’re on the list! We’ll email <strong>' + email.replace(/[<>&]/g, '') + '</strong> the moment Glory Kids Membership opens.') +
              '</div>';
          } else { throw new Error((res && res.error) || 'Something went wrong'); }
        })
        .catch(function (e) {
          err.textContent = e.message + ' — please try again.'; err.style.display = 'block';
          go.disabled = false; go.textContent = 'Notify me at launch →';
        });
    });
    body().querySelector('#gk-mem-email').focus();
  }

  /* ---------- checkout ---------------------------------------------- */
  function currentUser() {
    return (typeof auth !== 'undefined' && auth.currentUser) ? auth.currentUser : null;
  }

  // PayPal's JS SDK needs to be loaded once, with the client-id in the
  // script URL itself — can't be requested per-checkout like a normal API
  // call. Cached on window so repeat checkouts in one page view don't
  // re-inject it.
  var PAYPAL_CLIENT_ID = 'BAApvD_Zb9FcjZo44jT5oUS-v8iSA788-nrLqh8GmwVJpBcs2O3TtLGVCTbKi_Oc9Zg_a3G6YQWKD2R308';
  var paypalSdkPromise = null;
  function loadPaypalSdk() {
    if (window.paypal) return Promise.resolve(window.paypal);
    if (paypalSdkPromise) return paypalSdkPromise;
    paypalSdkPromise = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = 'https://www.paypal.com/sdk/js?client-id=' + PAYPAL_CLIENT_ID + '&vault=true&intent=subscription';
      s.onload = function () { resolve(window.paypal); };
      s.onerror = function () { paypalSdkPromise = null; s.remove(); reject(new Error('Could not load PayPal.')); }; // so trying again really tries again
      document.head.appendChild(s);
    });
    return paypalSdkPromise;
  }

  function priceLine(d) {
    var usd = Number(d.estimatedUsd || d.priceUSD);
    if (!usd) return '';
    return '<strong>$' + (usd % 1 ? usd.toFixed(2) : usd) + ' a ' + (d.frequency === 'annual' ? 'year' : 'month') + '.</strong> ';
  }
  // Says what happened and how to get help, above the PayPal buttons.
  function payNote(text) {
    var e = ov && body().querySelector('#gk-mem-err');
    if (!e) return;
    e.textContent = text + ' Still stuck? Email ';
    var a = document.createElement('a');
    a.href = 'mailto:hello.glorykids@gmail.com?subject=Help%20joining%20Glory%20Kids'; a.textContent = 'hello.glorykids@gmail.com';
    a.style.color = 'inherit';
    e.appendChild(a); e.appendChild(document.createTextNode(' and we’ll help you join.'));
    e.style.margin = '0 0 1rem'; e.style.display = 'block';
  }

  // Lets us know someone couldn't join, so we can write to them. Never in the way.
  var told = {};
  function tellUs(kind, detail, more) {
    if (told[kind]) return; told[kind] = 1;
    var user = currentUser();
    Promise.resolve(user ? user.getIdToken() : '').catch(function () { return ''; }).then(function (tok) {
      return fetch('/api/checkout-alert', {
        method: 'POST', keepalive: true,
        headers: Object.assign({ 'Content-Type': 'application/json' }, tok ? { Authorization: 'Bearer ' + tok } : {}),
        body: JSON.stringify(Object.assign({ kind: kind, detail: String((detail && detail.message) || detail || '').slice(0, 400), email: (user && user.email) || '' }, more || {}))
      });
    }).catch(function () {});
  }

  // Shared by individual + church checkout once we know exactly which plan
  // key, org name (church only) and location count (church only) to send.
  function runPaypalCheckout(user, planKey, extra) {
    body().innerHTML = '<h3>Starting your membership…</h3><p>One moment…</p>';

    user.getIdToken().then(function (idToken) {
      return Promise.all([
        idToken,
        fetch('/api/paypal-subscription-start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + idToken },
          body: JSON.stringify(Object.assign({ plan: planKey }, extra || {}))
        }).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); }),
        loadPaypalSdk()
      ]);
    }).then(function (results) {
      var idToken = results[0], res = results[1], paypal = results[2];
      if (!res.ok) {
        if (!(res.d && (res.d.already || res.d.foundingEnded))) tellUs('join-start', (res.d && res.d.error) || 'The checkout didn’t start');
        body().innerHTML = '<h3>Hold on</h3><p>' + ((res.d && res.d.error) || 'We couldn’t start checkout just now.') + '</p>' +
          (res.d && res.d.already ? '<a class="gk-mem-btn" style="display:block;text-align:center;text-decoration:none" href="dashboard.html">Go to my dashboard</a>' : '');
        return;
      }
      var subId = res.d.subId, ppPlanId = res.d.ppPlanId, quantity = res.d.quantity || 1;

      body().innerHTML =
        '<h3>' + PLAN_LABEL[planKey] + ' Membership</h3>' +
        '<p>' + priceLine(res.d) + 'Pay with PayPal, or choose <strong>Debit or Credit Card</strong> if you see it.</p>' +
        '<p><strong>Paying by card?</strong> Look for “Save info &amp; create your PayPal account” near the bottom of PayPal’s form and switch it off. If you leave it on, PayPal asks you to make a password.</p>' +
        '<div class="gk-mem-err" id="gk-mem-err" role="alert"></div>' +
        '<div id="gk-paypal-btn"></div>' +
        '<p style="margin:.9rem 0 0;text-align:center">Having trouble subscribing? <a href="/contact.html#membership" target="_blank" rel="noopener" style="color:inherit;font-weight:700">Contact us here</a>. We reply within 24 hours.</p>';

      paypal.Buttons({
        style: { shape: 'pill', color: 'blue', layout: 'vertical', label: 'subscribe' },
        createSubscription: function (data, actions) {
          var order = { plan_id: ppPlanId, quantity: quantity, custom_id: subId };
          // Nothing is posted to members, so PayPal must not ask for (or check)
          // a delivery address. If PayPal ever refuses the setting, pay without it.
          return actions.subscription.create(Object.assign({ application_context: { shipping_preference: 'NO_SHIPPING', user_action: 'SUBSCRIBE_NOW' } }, order))
            .catch(function (e) { console.warn('PayPal refused NO_SHIPPING', e); return actions.subscription.create(order); });
        },
        onCancel: function () { payNote('You closed PayPal before finishing, so your membership hasn’t started. If PayPal asked for a password, it may know your email from an older PayPal account. Try again below with a different email on PayPal’s form.'); },
        onApprove: function (data) {
          body().innerHTML = '<h3>Confirming your payment…</h3><p>One moment — almost done.</p>';
          // PayPal often reports a just-approved subscription as APPROVED for
          // a few seconds before it turns ACTIVE (202 from confirm), so retry
          // for ~30s before falling back to the "processing" message. The
          // PayPal webhook still activates it later if this window passes.
          var attempts = 0;
          function confirmOnce() {
            attempts++;
            return user.getIdToken().then(function (tok) {
              return fetch('/api/paypal-subscription-confirm', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok },
                body: JSON.stringify({ subId: subId, ppSubscriptionId: data.subscriptionID })
              });
            }).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, status: r.status, d: d }; }); })
              .catch(function () { return { ok: false, status: 0, d: {} }; })
              .then(function (res2) {
                if (res2.ok && res2.d.ok) { location.href = 'dashboard.html?welcome=member'; return; }
                var retryable = res2.status === 202 || res2.status === 502 || res2.status === 0 || res2.status >= 500;
                if (retryable && attempts < 10) { return new Promise(function (r) { setTimeout(r, 3000); }).then(confirmOnce); }
                body().innerHTML = '<h3>Almost there</h3><p>Your payment went through and your membership is being switched on — this can take a few minutes. Check your <a href="dashboard.html">dashboard</a> shortly. If it hasn’t unlocked within 15 minutes, email <a href="mailto:hello.glorykids@gmail.com">hello.glorykids@gmail.com</a> with your PayPal receipt and we’ll sort it out right away.</p>';
                tellUs('join-confirm', 'Our check with PayPal ended with ' + (res2.status || 'no answer'), { subId: subId, ppSubscriptionId: data.subscriptionID });
                console.error('membership confirm failed', res2.status, res2.d, 'subscription', data.subscriptionID);
              });
          }
          confirmOnce();
        },
        onError: function (err) {
          console.error('PayPal button error', err);
          tellUs('join-paypal', err, { subId: subId });
          payNote('PayPal couldn’t finish the payment. Check that the name, address and ZIP code match the ones your bank has for the card, or try another card. If PayPal asks for a password, try a different email on its form.');
        }
      }).render('#gk-paypal-btn');
    }).catch(function (e) {
      tellUs('join-start', e);
      body().innerHTML = '<h3>Something went wrong</h3><p>Please try again in a moment, or email us and we’ll sort it out.</p>';
    });
  }

  function showChurchLocationStep(user, orgName, planKey) {
    planKey = CHURCH_PLANS[planKey] ? planKey : 'church';
    body().innerHTML =
      '<h3>Church plan</h3>' +
      '<p>' + (CHURCH_PLAN_COPY[planKey] || CHURCH_PLAN_COPY.church) + '</p>' +
      '<div class="gk-mem-err" id="gk-mem-err"></div>' +
      '<label for="gk-locations">Number of church locations</label>' +
      '<input id="gk-locations" type="number" min="1" step="1" value="1">' +
      '<button class="gk-mem-btn" id="gk-loc-go">Continue to payment</button>';
    body().querySelector('#gk-loc-go').addEventListener('click', function () {
      var n = parseInt(body().querySelector('#gk-locations').value, 10);
      var err = body().querySelector('#gk-mem-err');
      if (!n || n < 1) { err.textContent = 'Please enter at least 1 location.'; err.style.display = 'block'; return; }
      runPaypalCheckout(user, planKey, { orgName: orgName, locations: n });
    });
  }

  function startCheckout(plan, orgName) {
    plan = PLAN_LABEL[plan] ? plan : 'monthly';
    var user = currentUser();
    if (!user) {
      // Send them to sign up, then straight back into checkout for this plan
      // — on whichever page they actually started on, not a hardcoded one,
      // so campaign/landing pages don't lose their visitor to the generic
      // curriculum page mid-funnel.
      var page = location.pathname.split('/').pop() || 'index.html';
      var back = page + '?checkout=1&plan=' + plan;
      location.href = 'signup.html?redirect=' + encodeURIComponent(back);
      return;
    }
    open();

    // Church plans need the church/ministry name first, then how many
    // locations.
    if (isChurchPlan(plan)) {
      if (!orgName) {
        body().innerHTML =
          '<h3>Church plan</h3>' +
          '<p>What’s the name of your church or ministry? This licenses the curriculum to your whole team.</p>' +
          '<div class="gk-mem-err" id="gk-mem-err"></div>' +
          '<label for="gk-org">Church / ministry name</label>' +
          '<input id="gk-org" type="text" placeholder="Grace Community Church">' +
          '<button class="gk-mem-btn" id="gk-org-go">Continue</button>';
        body().querySelector('#gk-org-go').addEventListener('click', function () {
          var v = (body().querySelector('#gk-org').value || '').trim();
          var err = body().querySelector('#gk-mem-err');
          if (v.length < 2) { err.textContent = 'Please enter your church or ministry name.'; err.style.display = 'block'; return; }
          showChurchLocationStep(user, v, plan);
        });
        body().querySelector('#gk-org').focus();
        return;
      }
      showChurchLocationStep(user, orgName, plan);
      return;
    }

    runPaypalCheckout(user, plan);
  }

  /* ---------- wire the page ----------------------------------------- */
  function handleCta(e, plan) {
    e.preventDefault();
    if (typeof window.gkTrack === 'function') window.gkTrack('InitiateCheckout', { plan: plan || 'monthly' });
    if (LIVE) startCheckout(plan || 'monthly');
    else showWaitlist(plan);
  }

  function init() {
    // Delegated so it also catches pricing cards injected later by
    // pricing-data.js / content.js.
    document.addEventListener('click', function (e) {
      var el = e.target.closest && e.target.closest('[data-checkout-plan],[data-membership-cta]');
      if (!el) return;
      if (el.hasAttribute('data-checkout-plan')) handleCta(e, el.getAttribute('data-checkout-plan'));
      else handleCta(e, el.getAttribute('data-membership-cta') || null);
    });

    // Arriving back from signup with ?checkout=1&plan=… → resume automatically.
    if (LIVE) {
      var m = /[?&]plan=([a-z_-]+)/.exec(location.search);
      if (m && PLAN_LABEL[m[1]] && forceCheckout) {
        var tries = 0;
        var t = setInterval(function () {
          tries++;
          if (currentUser()) { clearInterval(t); startCheckout(m[1]); }
          else if (tries > 80) clearInterval(t);
        }, 250);
      }
    }

    // Reflect live state in button copy. Runs a few times because some
    // pricing cards are injected after load by pricing-data.js / content.js.
    if (LIVE) {
      var relabel = function () {
        document.querySelectorAll('[data-checkout-plan]').forEach(function (el) {
          if (/waitlist/i.test(el.textContent)) {
            var lbl = PLAN_LABEL[el.getAttribute('data-checkout-plan')] || 'Now';
            el.textContent = 'Subscribe — ' + lbl + ' →';
          }
        });
      };
      relabel();
      var n = 0, ri = setInterval(function () { relabel(); if (++n > 8) clearInterval(ri); }, 500);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.GKMembership = { waitlist: showWaitlist, checkout: startCheckout, live: LIVE };
})();
