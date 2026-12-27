/* ============================================================
   gk-forms.js — generic form handler
   ============================================================
   Any <form data-gk-form="NAME"> on the page is POSTed to
   /api/form-submit as { formId:NAME, data:{...named fields} }.
   - a hidden <input name="_hp"> field acts as a honeypot
   - data-gk-form="newsletter" (or a checked field named
     "newsletter") also subscribes the email in MailerLite
   - data-gk-form="free-lessons" → MailerLite "Free 10 Lessons"
     group (fires the 10-lesson automation). First time shows
     "check your inbox"; if the email is already in the group it
     shows "we already sent it". A local flag also flips every
     other free-lessons form on the site to the "already" state.
   - data-gk-form="waitlist" → MailerLite "Membership Waitlist".
   - data-gk-form="signup-nudge" → MailerLite "Signup Nudge" group (a visitor
     who opened a free-with-account lesson but didn't sign up on the spot;
     fires the "complete your free account" automation). An optional
     <input type="hidden" name="redirect"> carries the lesson's own URL so
     the automation email can send them straight back to it after signup.
   - data-gk-form="book-waitlist" → MailerLite "Book and Journal Waitlist"
     group (the /hearing-gods-voice page's bottom waitlist signup). No
     other action.
   - on success the form is replaced with a thank-you message
     (or, if present, #success-msg is shown and the form hidden)
   Optional: define window.gkFormExtra() → object merged into data.
   ============================================================ */
(function () {
  var FREE_FLAG = 'gk_free_lessons_optin';
  var WAIT_FLAG = 'gk_waitlist_optin';
  var NUDGE_FLAG = 'gk_signup_nudge_optin';

  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) {} }

  var MESSAGES = {
    'free-lessons': {
      'new': '✅ Check your inbox — your 10 free lessons are on the way! (Peek in spam if you don’t see them in a minute.)',
      'already': '✅ You’re already on the list — check your inbox (and your spam folder) for your 10 free lessons.'
    },
    'waitlist': {
      'new': '✅ You’re on the waitlist! We’ll email you the moment Glory Kids Membership opens.',
      'already': '✅ You’re already on the waitlist — hang tight, we’ll be in touch soon.'
    },
    'signup-nudge': {
      'new': '✅ Check your inbox — we’ve sent you a link to finish creating your free account.',
      'already': '✅ Already sent! Check your inbox (and spam folder) for the link to finish your free account.'
    },
    'book-waitlist': {
      'new': '✅ You’re on the list — we’ll email you the moment the book and journals are ready.'
    },
    'newsletter': { 'new': 'You’re subscribed — check your inbox!' }
  };

  function serialize(form) {
    var data = {};
    form.querySelectorAll('input[name], select[name], textarea[name]').forEach(function (el) {
      if (!el.name || el.name === '_hp') return;
      if (el.type === 'checkbox') { if (el.checked) data[el.name] = el.value || 'yes'; return; }
      if (el.type === 'radio') { if (el.checked) data[el.name] = el.value; return; }
      if (el.value) data[el.name] = el.value;
    });
    if (typeof window.gkFormExtra === 'function') {
      try { Object.assign(data, window.gkFormExtra(form) || {}); } catch (e) {}
    }
    return data;
  }

  function showNote(form, msg) {
    var success = document.getElementById('success-msg');
    if (success) { form.style.display = 'none'; success.style.display = 'block'; return; }
    var note = document.createElement('div');
    note.className = 'gk-form-success';
    note.style.cssText = 'padding:1.25rem 1.5rem;border-radius:12px;background:#e7f6ec;color:#1b7a3d;font:600 0.95rem Inter,system-ui,sans-serif;line-height:1.5;';
    note.textContent = msg;
    form.replaceWith(note);
  }

  function done(form, formId, res) {
    var set = MESSAGES[formId];
    if (set) {
      var key = (res && res.already) ? 'already' : 'new';
      var msg = set[key] || set['new'];
      if (formId === 'free-lessons') lsSet(FREE_FLAG, '1');
      if (formId === 'waitlist') lsSet(WAIT_FLAG, '1');
      if (formId === 'signup-nudge') lsSet(NUDGE_FLAG, '1');
      if (!(res && res.already) && typeof window.gkTrack === 'function') window.gkTrack('Lead', { form: formId });
      showNote(form, msg);
      return;
    }
    showNote(form, 'Thanks — we’ve got your message and will be in touch soon.');
  }

  function wire(form) {
    if (form.__gkWired) return;
    form.__gkWired = true;

    var formId = form.getAttribute('data-gk-form') || 'generic';

    // If this visitor has already opted in elsewhere, don't make them
    // re-submit — show the "already sent" state right away.
    if (formId === 'free-lessons' && lsGet(FREE_FLAG)) {
      showNote(form, MESSAGES['free-lessons']['already']);
      return;
    }
    if (formId === 'waitlist' && lsGet(WAIT_FLAG)) {
      showNote(form, MESSAGES['waitlist']['already']);
      return;
    }
    if (formId === 'signup-nudge' && lsGet(NUDGE_FLAG)) {
      showNote(form, MESSAGES['signup-nudge']['already']);
      return;
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var hp = form.querySelector('input[name="_hp"]');
      var data = serialize(form);
      if (hp && hp.value) { done(form, formId, {}); return; } // honeypot — pretend success

      var btn = form.querySelector('button[type="submit"], button:not([type])');
      var label = btn && btn.textContent;
      if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }

      // The opt-in flows go straight to MailerLite (no Firestore dependency);
      // everything else goes through the generic form-submit endpoint.
      var isOptin = formId === 'free-lessons' || formId === 'waitlist' || formId === 'signup-nudge' || formId === 'book-waitlist';
      var utm = window.GK_UTM || {};
      var url = isOptin ? '/api/mailerlite' : '/api/form-submit';
      var body = isOptin
        ? { action: formId, email: data.email || '', name: data.firstName || data.name || '', lastName: data.lastName || '', role: data.role || '', source: location.href, redirect: data.redirect || '', utm_source: utm.utm_source || '', utm_medium: utm.utm_medium || '', utm_campaign: utm.utm_campaign || '' }
        : {
            formId: formId,
            data: data,
            pageUrl: location.href,
            _hp: hp ? hp.value : '',
            newsletter: formId === 'newsletter' || !!form.querySelector('input[name="newsletter"]:checked'),
            utm_source: utm.utm_source || '', utm_medium: utm.utm_medium || '', utm_campaign: utm.utm_campaign || ''
          };

      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }).then(function (r) { return r.json().catch(function () { return {}; }); })
        .then(function (res) {
          if (res && res.ok) {
            done(form, formId, res);
          } else {
            throw new Error((res && res.error) || 'Submit failed');
          }
        })
        .catch(function (err) {
          alert('Sorry — ' + err.message + '. Please try again or email us directly.');
          if (btn) { btn.disabled = false; btn.textContent = label; }
        });
    });
  }

  /* "I am a…" dropdown, added to every opt-in / newsletter form so Robert can
     see who signs up (parents, homeschoolers, church leaders, volunteers…).
     Keys must match ROLES in netlify/functions/_lib/mailerlite.js. */
  var ROLE_OPTIONS = [
    ['parent', 'Parent or grandparent'],
    ['homeschool', 'Homeschool parent'],
    ['church_leader', "Children's pastor / ministry leader"],
    ['volunteer', 'Sunday School teacher / volunteer'],
    ['school', 'Christian school teacher'],
    ['other', 'Other']
  ];
  var ROLE_FORMS = { 'newsletter': 1, 'free-lessons': 1, 'waitlist': 1, 'signup-nudge': 1, 'book-waitlist': 1 };
  function roleSelectHtml() {
    return '<option value="" disabled selected>I am a…</option>' +
      ROLE_OPTIONS.map(function (o) { return '<option value="' + o[0] + '">' + o[1] + '</option>'; }).join('');
  }
  window.GK_ROLE_OPTIONS_HTML = roleSelectHtml();
  function addRoleSelect(form) {
    if (!ROLE_FORMS[form.getAttribute('data-gk-form')] || form.querySelector('select[name="role"]')) return;
    var sel = document.createElement('select');
    sel.name = 'role'; sel.required = true; sel.className = 'gk-role-select';
    sel.setAttribute('aria-label', 'I am a…');
    sel.innerHTML = roleSelectHtml();
    var email = form.querySelector('input[type="email"]');
    if (email && email.parentNode === form) email.insertAdjacentElement('afterend', sel);
    else {
      var btn = form.querySelector('button[type="submit"], button:not([type])');
      if (btn && btn.parentNode) btn.parentNode.insertBefore(sel, btn); else form.appendChild(sel);
    }
  }

  /* Every signup form asks for a first and last name. The welcome emails greet
     people by first name; MailerLite stores the last name separately. */
  function addNames(form) {
    if (!ROLE_FORMS[form.getAttribute('data-gk-form')]) return;
    var email = form.querySelector('input[type="email"]');
    if (!email) return;
    [['firstName', 'First name', 'given-name'], ['lastName', 'Last name', 'family-name']].forEach(function (n) {
      if (form.querySelector('input[name="' + n[0] + '"]')) return;
      var inp = document.createElement('input');
      inp.type = 'text'; inp.name = n[0]; inp.required = true; inp.maxLength = 60;
      inp.className = (email.className + ' gk-name').trim();
      inp.style.cssText = email.style.cssText;
      inp.placeholder = n[1]; inp.autocomplete = n[2];
      inp.setAttribute('aria-label', n[1]);
      email.insertAdjacentElement('beforebegin', inp);
    });
  }

  function init() { document.querySelectorAll('form[data-gk-form]').forEach(function (f) { addNames(f); addRoleSelect(f); wire(f); }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  // Re-scan for forms injected after load (e.g. blog-post.html renders its
  // opt-in box from JS once the post data arrives).
  window.gkFormsRescan = init;
})();
