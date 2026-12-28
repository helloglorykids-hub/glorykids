/* ============================================================
   free-library.js — the no-account free lesson unlock
   ============================================================
   Replaces the old "create a free account" gate for the free lesson
   library with a single Name + Email capture, remembered per-browser
   via localStorage. Reuses the existing /api/mailerlite "signup-nudge"
   action/group (already wired, already working) — this file just
   changes what happens client-side on success: instant unlock instead
   of "check your inbox."

   Usage: GKFreeLibrary.requireAccess(function () { ...do the thing... })
   Calls the callback immediately if already unlocked this browser;
   otherwise shows the modal, unlocks on successful submit, then calls it.
   ============================================================ */
window.GKFreeLibrary = (function () {
  var EMAIL_KEY = 'gk_free_library_email';
  var LINK_KEY = 'gk_free_library_link';
  var linkUnlocked = false;

  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) {} }

  // Emails link back with ?unlocked=1 (see unlock_url in _lib/mailerlite.js), so
  // a subscriber who opens the email on another phone or computer isn't asked to
  // sign up again. utm_medium=email covers links sent before that was added.
  // The flag is then removed from the address bar so a copied link doesn't carry it.
  (function unlockFromEmailLink() {
    try {
      var q = new URLSearchParams(window.location.search);
      var flagged = q.get('unlocked') === '1';
      if (!flagged && (q.get('utm_medium') || '').toLowerCase() !== 'email') return;
      lsSet(LINK_KEY, '1');
      linkUnlocked = true;
      if (flagged) {
        q.delete('unlocked');
        var rest = q.toString();
        window.history.replaceState(window.history.state, '', window.location.pathname + (rest ? '?' + rest : '') + window.location.hash);
      }
    } catch (e) {}
  })();

  function isUnlocked() { return linkUnlocked || !!lsGet(EMAIL_KEY) || !!lsGet(LINK_KEY); }
  function unlockedEmail() { return lsGet(EMAIL_KEY) || ''; }

  function track(name, params) {
    if (typeof window.gtag === 'function') { try { window.gtag('event', name, params || {}); } catch (e) {} }
  }

  var modalEl = null;
  var pendingCallback = null;

  function buildModal() {
    if (modalEl) return modalEl;
    modalEl = document.createElement('div');
    modalEl.id = 'gkflModal';
    modalEl.innerHTML =
      '<div class="gkfl-backdrop"></div>' +
      '<div class="gkfl-box" role="dialog" aria-modal="true" aria-labelledby="gkflTitle">' +
        '<button type="button" class="gkfl-close" aria-label="Close">&times;</button>' +
        '<h3 id="gkflTitle">Get Your Free Printable Lesson Pack</h3>' +
        '<p class="gkfl-sub">Enter your name and email to download the PDF: a full lesson plan with a game, Bible story, Holy Spirit activation, small group questions and a prayer. It also unlocks all 37 free lessons.</p>' +
        '<form class="gkfl-form">' +
          '<div class="gkfl-error" style="display:none;"></div>' +
          '<div class="gkfl-names">' +
            '<input type="text" name="firstName" placeholder="First name" aria-label="First name" autocomplete="given-name" maxlength="60" required />' +
            '<input type="text" name="lastName" placeholder="Last name" aria-label="Last name" autocomplete="family-name" maxlength="60" required />' +
          '</div>' +
          '<input type="email" name="email" placeholder="you@example.com" autocomplete="email" required />' +
          '<select name="role" required aria-label="I am a…">' +
            '<option value="" disabled selected>I am a…</option>' +
            '<option value="parent">Parent or grandparent</option>' +
            '<option value="homeschool">Homeschool parent</option>' +
            '<option value="church_leader">Children&rsquo;s pastor / ministry leader</option>' +
            '<option value="volunteer">Sunday School teacher / volunteer</option>' +
            '<option value="school">Christian school teacher</option>' +
            '<option value="other">Other</option>' +
          '</select>' +
          '<button type="submit">Get the free PDF</button>' +
        '</form>' +
        '<p class="gkfl-fine">Instant download. No credit card required.</p>' +
      '</div>';
    document.body.appendChild(modalEl);

    var style = document.createElement('style');
    style.textContent =
      '#gkflModal{position:fixed;inset:0;z-index:3000;display:none;align-items:center;justify-content:center;padding:20px;}' +
      '#gkflModal.open{display:flex;}' +
      '#gkflModal .gkfl-backdrop{position:absolute;inset:0;background:rgba(10,10,12,0.72);}' +
      '#gkflModal .gkfl-box{position:relative;background:#FFF9ED;color:#06245A;border-radius:20px;padding:2rem 1.75rem;max-width:460px;width:100%;max-height:calc(100dvh - 32px);overflow:auto;box-shadow:0 30px 80px rgba(0,0,0,0.5);font:500 1.03rem/1.55 Figtree,system-ui,sans-serif;}' +
      '#gkflModal .gkfl-close{position:absolute;top:10px;right:12px;width:44px;height:44px;background:none;border:0;color:#06245A;font-size:1.8rem;line-height:1;cursor:pointer;}' +
      '#gkflModal h3{color:#06245A;font:800 1.65rem/1.15 Fraunces,Georgia,serif;font-variation-settings:"SOFT" 100,"opsz" 144;margin:0 40px 10px 0;}' +
      '#gkflModal .gkfl-sub{margin:0 0 18px;}' +
      '#gkflModal .gkfl-form{display:flex;flex-direction:column;gap:12px;}' +
      '#gkflModal .gkfl-names{display:flex;gap:12px;}#gkflModal .gkfl-names input{min-width:0;}' +
      '#gkflModal .gkfl-form input,#gkflModal .gkfl-form select{width:100%;height:52px;box-sizing:border-box;padding:0 15px;border-radius:12px;border:2px solid rgba(6,36,90,.32);background:#fff;color:#06245A;font:600 1.03rem/1.2 Figtree,system-ui,sans-serif;}' +
      '#gkflModal .gkfl-form input::placeholder{color:#5b6076;opacity:1;}' +
      '#gkflModal .gkfl-form button{margin-top:4px;min-height:54px;border:0;border-radius:99px;background:#FF4B32;color:#17191C;font:800 1.1rem/1.1 Fraunces,Georgia,serif;cursor:pointer;}' +
      '#gkflModal .gkfl-form button:hover{background:#ff6a54;}' +
      '#gkflModal .gkfl-form button:disabled{opacity:0.6;cursor:default;}' +
      '#gkflModal .gkfl-error{background:#ffe4de;color:#7a1505;border-radius:12px;padding:11px 14px;font-weight:600;}' +
      '#gkflModal .gkfl-fine{margin:14px 0 0;font-size:.97rem;}';
    document.head.appendChild(style);

    modalEl.querySelector('.gkfl-close').addEventListener('click', closeModal);
    modalEl.querySelector('.gkfl-backdrop').addEventListener('click', closeModal);
    modalEl.querySelector('.gkfl-form').addEventListener('submit', handleSubmit);

    return modalEl;
  }

  function openModal(onReady) {
    pendingCallback = onReady;
    buildModal().classList.add('open');
    track('free_library_signup_started', {});
  }

  function closeModal() {
    if (modalEl) modalEl.classList.remove('open');
    pendingCallback = null;
  }

  function handleSubmit(e) {
    e.preventDefault();
    var form = e.target;
    var name = form.firstName.value.trim();
    var lastName = form.lastName ? form.lastName.value.trim() : '';
    var email = form.email.value.trim();
    var role = form.role ? form.role.value : '';
    var errEl = form.querySelector('.gkfl-error');
    if (errEl) { errEl.style.display = 'none'; }
    // Already signed up with this address: no second sign-up, straight to the PDF.
    if (form.gkBound && email && email.toLowerCase() === unlockedEmail().toLowerCase()) { if (form.gkUnlocked) form.gkUnlocked(); return; }
    if (!name || !lastName || !email || !role) return;

    var btn = form.querySelector('button[type="submit"]');
    var original = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Please wait…';

    fetch('/api/mailerlite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'signup-nudge', email: email, name: name, lastName: lastName, role: role, source: location.href, redirect: location.pathname })
    }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (data) { return { httpOk: r.ok, data: data }; });
      })
      .then(function (result) {
        var res = result.data;
        if (!result.httpOk || !res || res.ok !== true) throw new Error((res && res.error) || 'Something went wrong — please try again.');
        lsSet(EMAIL_KEY, email);
        track('free_library_signup_completed', { email_domain: (email.split('@')[1] || ''), signup_role: role });
        // generate_lead is already a GA4 key event, so free-library signups show up as conversions.
        track('generate_lead', { method: 'free_library', page_path: location.pathname });
        btn.disabled = false;
        btn.textContent = original;
        var cb = form.gkUnlocked || pendingCallback;
        pendingCallback = null;
        closeModal();
        if (cb) cb();
      })
      .catch(function (err) {
        btn.disabled = false;
        btn.textContent = original;
        if (errEl) { errEl.textContent = err.message; errEl.style.display = 'block'; }
      });
  }

  // Same sign-up as the pop-up, for a form that sits in the page itself.
  function bindForm(form, onReady) {
    if (onReady) form.gkUnlocked = onReady;
    if (form.gkBound) return;
    form.gkBound = true;
    form.addEventListener('focusin', function () { track('free_library_signup_started', { placement: 'inline' }); }, { once: true });
    form.addEventListener('submit', handleSubmit);
  }

  // Fills in what we already know. Someone who signed up here before only has to press the button.
  function prefill(form, user) {
    var parts = String((user && user.displayName) || '').trim().split(/\s+/);
    if (!form.email.value) form.email.value = unlockedEmail() || (user && user.email) || '';
    if (parts[0] && !form.firstName.value) { form.firstName.value = parts[0]; form.lastName.value = form.lastName.value || parts.slice(1).join(' '); }
    var fit = function () {
      var known = !!unlockedEmail() && form.email.value.trim().toLowerCase() === unlockedEmail().toLowerCase();
      [form.firstName, form.lastName, form.role].forEach(function (f) { f.required = !known; });
    };
    fit();
    if (!form.gkFit) { form.gkFit = true; form.email.addEventListener('input', fit); }
  }

  function requireAccess(onReady) {
    track('free_lesson_cta_clicked', {});
    if (isUnlocked()) { if (onReady) onReady(); return; }
    openModal(onReady);
  }

  return { requireAccess: requireAccess, prefill: prefill, bindForm: bindForm, isUnlocked: isUnlocked, unlockedEmail: unlockedEmail, track: track };
})();
