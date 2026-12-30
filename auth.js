/* ============================================================
   GLORY KIDS — AUTH MODULE
   Handles: auth state, nav injection, page guards, logout
   ============================================================ */

/* ─── Wait for Firebase to be ready ─────────────────────────── */
function onFirebaseReady(cb) {
  if (typeof firebase !== 'undefined' && firebase.apps && firebase.apps.length) {
    cb();
  } else {
    document.addEventListener('DOMContentLoaded', cb);
  }
}

/* While an account is being made, the page must not move on: leaving early lost
   people's names and left them unsure whether they had an account. */
let authBusy = false;
const RETURN_KEY = 'gk_return_to';
const within = (promise, ms) => Promise.race([promise, new Promise(r => setTimeout(r, ms))]);

onFirebaseReady(() => {
  keepRedirectOnLinks();
  // Carry the email over from sign up, so it isn't typed twice.
  try {
    const known = sessionStorage.getItem('gk_auth_email'), box = document.getElementById('login-email') || document.getElementById('reset-email');
    if (known && box && !box.value) box.value = known;
  } catch (e) {}
  completeGoogleRedirect();

  /* ─── AUTH STATE OBSERVER — runs on every page ─────────────── */
  auth.onAuthStateChanged(user => {
    updateNav(user);

    // Cache admin status for site-settings.js (page-visibility guard).
    if (!user) {
      try { localStorage.removeItem('gk_is_admin'); } catch (e) {}
    } else if (window.GK && GK.getUserRecord) {
      GK.getUserRecord(user.uid).then(rec => {
        try { localStorage.setItem('gk_is_admin', rec && rec.isAdmin ? '1' : '0'); } catch (e) {}
      }).catch(() => {});
    }

    // Protect dashboard — redirect to login if not signed in
    const isProtected = document.body.dataset.protected === 'true';
    if (isProtected && !user) {
      window.location.href = 'login.html?redirect=' + encodeURIComponent(window.location.pathname + window.location.search + window.location.hash);
    }

    // Redirect away from login/signup if already signed in
    const isAuthPage = document.body.dataset.authPage === 'true';
    if (isAuthPage && user && !authBusy) {
      authBusy = true;
      within(Promise.resolve().then(() => GK.ensureUserRecord(user)).catch(e => console.warn('ensureUserRecord failed', e)), 4000)
        .then(() => { window.location.href = postAuthRedirect(); });
    }
  });
});

/* Where to go after signing in/up. Only same-site paths are honoured, so a
   crafted ?redirect=https://evil.example link can't bounce people off-site. */
function postAuthRedirect(target) {
  const r = target || new URLSearchParams(window.location.search).get('redirect');
  if (!r) return 'dashboard.html';
  try {
    const u = new URL(r, window.location.href);
    if (u.origin === window.location.origin) return u.pathname + u.search + u.hash;
  } catch (e) {}
  return 'dashboard.html';
}

/* Someone part-way through joining can move between sign up, sign in and
   "Forgot password?" and still end up at payment. */
function keepRedirectOnLinks() {
  const r = new URLSearchParams(window.location.search).get('redirect');
  if (!r) return;
  try { localStorage.setItem(RETURN_KEY, JSON.stringify({ to: r, at: Date.now() })); } catch (e) {}
  document.querySelectorAll('main a[href]').forEach(a => {
    if (/^\/?(login|signup|forgot-password)\.html$/.test(a.getAttribute('href'))) a.href = authLink(a.getAttribute('href'));
  });
}
function authLink(page) {
  const r = new URLSearchParams(window.location.search).get('redirect');
  return page + (r ? '?redirect=' + encodeURIComponent(r) : '');
}
// The reset email opens a fresh page, so the way back is kept for two hours.
function takeReturnTo() {
  try {
    const v = JSON.parse(localStorage.getItem(RETURN_KEY) || 'null');
    localStorage.removeItem(RETURN_KEY);
    return v && Date.now() - v.at < 2 * 60 * 60 * 1000 ? v.to : '';
  } catch (e) { return ''; }
}

/* ─── UPDATE NAV BASED ON AUTH STATE ───────────────────────── */
// The homepage has its own on-page pricing section (#pricing-premium) —
// send nav CTAs there so visitors see and compare plans before checkout.
// Every other page has no such section, so fall back to the dedicated
// pricing page instead.
function pricingHref() {
  const isHome = location.pathname === '/' || location.pathname.replace(/^\//, '') === 'index.html';
  return isHome ? '#pricing' : '/glory-kids-curriculum.html#pricing';
}

// The same markup the way the browser writes it, so it can be compared.
function menuHtml(html) { const t = document.createElement('div'); t.innerHTML = html; return t.innerHTML.trim(); }

function updateNav(user) {
  const actions = document.querySelector('.nav__actions');
  if (!actions) return;

  if (user) {
    const initials = getInitials(user.displayName || user.email);
    const photoURL  = user.photoURL;
    const menu = `
      <a href="/dashboard.html" class="nav__link" style="font-weight:600;">My Library</a>
      <div class="nav__user" id="nav-user-menu">
        <button class="nav__user-btn" onclick="toggleUserMenu()">
          ${photoURL
            ? `<img src="${photoURL}" class="nav__user-photo" alt="Profile" />`
            : `<div class="nav__user-initials">${initials}</div>`}
          <span class="nav__user-name">${(user.displayName || user.email).split(' ')[0]}</span>
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" style="opacity:.6"><path d="M2 4l4 4 4-4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
        </button>
        <div class="nav__user-dropdown" id="user-dropdown">
          <div class="nav__user-info">
            <div class="nav__user-info-name">${user.displayName || 'Member'}</div>
            <div class="nav__user-info-email">${user.email}</div>
          </div>
          <div class="nav__user-dropdown-divider"></div>
          <a href="/dashboard.html" class="nav__user-dropdown-item">My Dashboard</a>
          <a href="${pricingHref()}" class="nav__user-dropdown-item">Upgrade to Glory Kids</a>
          <a href="/free-bible-lessons.html" class="nav__user-dropdown-item">Free Lessons</a>
          <div class="nav__user-dropdown-divider"></div>
          <button class="nav__user-dropdown-item nav__user-dropdown-signout" onclick="signOut()">
            Sign Out
          </button>
        </div>
      </div>
    `;
    if (actions.innerHTML.trim() !== menuHtml(menu)) actions.innerHTML = menu;
    try { localStorage.setItem('gk_nav_user', actions.innerHTML.trim()); } catch (e) {}
    // Close dropdown when clicking outside
    document.addEventListener('click', e => {
      if (!document.getElementById('nav-user-menu')?.contains(e.target)) {
        closeUserMenu();
      }
    });
  } else {
    try { localStorage.removeItem('gk_nav_user'); } catch (e) {}
    // The page already shows Login and Join. Redrawing them made the bar flicker.
    if (document.getElementById('nav-user-menu')) actions.innerHTML = `
      <a href="/login.html" class="gk-nav-btn gk-nav-btn--ghost">Login</a>
      <a href="${pricingHref()}" class="gk-nav-btn gk-nav-btn--cta">Start Membership</a>
    `;
  }
}

/* ─── USER MENU TOGGLE ──────────────────────────────────────── */
function toggleUserMenu() {
  const dd = document.getElementById('user-dropdown');
  if (dd) dd.classList.toggle('open');
}
function closeUserMenu() {
  const dd = document.getElementById('user-dropdown');
  if (dd) dd.classList.remove('open');
}

/* ─── SIGN OUT ──────────────────────────────────────────────── */
async function signOut() {
  try {
    await auth.signOut();
  } catch (e) {
    alert('We could not sign you out. Please check your connection and try again.');
    return;
  }
  // The top bar is drawn from this copy, so it goes too. The address is from
  // the root: a lesson or pack page would otherwise look in its own folder.
  try { ['gk_nav_user', 'gk_is_admin'].forEach(k => localStorage.removeItem(k)); } catch (e) {}
  window.location.href = (window.GK_ROOT == null ? '/' : window.GK_ROOT) + 'index.html';
}

/* ─── HELPERS ────────────────────────────────────────────────── */
function getInitials(nameOrEmail) {
  if (!nameOrEmail) return '?';
  const parts = nameOrEmail.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return nameOrEmail[0].toUpperCase();
}

function showAuthError(elId, message) {
  const el = document.getElementById(elId);
  if (!el) return;
  el.textContent = message;
  el.style.display = 'flex';
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
function clearAuthError(elId) {
  const el = document.getElementById(elId);
  if (el) { el.textContent = ''; el.style.display = 'none'; }
}

// Lets us know when someone can't get in, so we can write to them. A single
// wrong password or a closed window is normal and isn't reported.
const NORMAL = ['auth/wrong-password', 'auth/user-not-found', 'auth/invalid-credential', 'auth/invalid-login-credentials', 'auth/email-already-in-use', 'auth/invalid-email',
  'auth/weak-password', 'auth/missing-password', 'auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/popup-blocked', 'auth/network-request-failed', 'auth/expired-action-code', 'auth/invalid-action-code'];
let wrongTries = 0;
const toldUs = {};
function tellUs(kind, code, email) {
  code = String(code || 'unknown');
  if (/password|credential/.test(code)) wrongTries++;
  const stuck = wrongTries >= 4;
  if (toldUs[kind] || (NORMAL.includes(code) && !stuck)) return;
  toldUs[kind] = true;
  fetch('/api/checkout-alert', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind, email: email || '', detail: stuck ? 'Their password was refused ' + wrongTries + ' times' : 'The sign-in service said: ' + code }) }).catch(() => {});
}

function friendlyError(code) {
  const map = {
    'auth/user-not-found':        'No account found with that email address.',
    'auth/wrong-password':        'Incorrect password. Please try again.',
    'auth/email-already-in-use':  'You already have a Glory Kids account with this email. Sign in to carry on.',
    'auth/invalid-email':         'Please enter a valid email address.',
    'auth/weak-password':         'Password must be at least 6 characters.',
    'auth/popup-closed-by-user':  'Google sign-in was cancelled.',
    'auth/network-request-failed':'Network error. Please check your connection.',
    'auth/too-many-requests':     'Too many attempts. Please try again later.',
    'auth/invalid-credential':    'That email and password don’t match. Try again, or use “Forgot password?” to choose a new one.',
    'auth/invalid-login-credentials': 'That email and password don’t match. Try again, or use “Forgot password?” to choose a new one.',
    'auth/missing-password':      'Please enter your password.',
    'auth/user-disabled':         'This account has been disabled. Please contact us for help.',
    'auth/popup-blocked':         'Your browser blocked the Google sign-in window. Please allow pop-ups and try again.',
    'auth/cancelled-popup-request': 'Google sign-in was cancelled.',
    'auth/operation-not-allowed': 'This sign-in method is not available right now. Please use email and password.',
    'auth/expired-action-code':   'This reset link has expired. Please request a new one.',
    'auth/invalid-action-code':   'This reset link is invalid or was already used. Please request a new one.',
  };
  return map[code] || 'Something went wrong. Please try again.';
}

function setLoading(btnId, loading, text) {
  const btn = document.getElementById(btnId);
  if (!btn) return;
  btn.disabled = loading;
  btn.innerHTML = loading
    ? `<span class="auth-spinner"></span> ${text || 'Please wait...'}`
    : btn.dataset.original;
}

/* ─── LOGIN FORM ─────────────────────────────────────────────── */
async function handleLogin(e) {
  e.preventDefault();
  clearAuthError('login-error');
  const email    = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  const remember = document.getElementById('remember-me')?.checked;

  const btn = document.getElementById('login-btn');
  btn.dataset.original = btn.innerHTML;
  setLoading('login-btn', true, 'Signing in...');

  try {
    const persistence = remember
      ? firebase.auth.Auth.Persistence.LOCAL
      : firebase.auth.Auth.Persistence.SESSION;
    await auth.setPersistence(persistence);
    await auth.signInWithEmailAndPassword(email, password);
    // onAuthStateChanged will redirect
  } catch (err) {
    setLoading('login-btn', false);
    showAuthError('login-error', friendlyError(err.code));
    tellUs('login', err.code, email);
  }
}

/* ─── SIGNUP FORM ────────────────────────────────────────────── */
async function handleSignup(e) {
  e.preventDefault();
  // Honeypot — real visitors never see or fill this field (same pattern
  // gk-forms.js uses elsewhere). A bot that blindly fills every input
  // trips it; silently no-op rather than error, so it learns nothing.
  const hp = document.getElementById('signup-hp');
  if (hp && hp.value) return;
  clearAuthError('signup-error');
  const name     = ['signup-first', 'signup-last'].map(id => document.getElementById(id).value.trim()).filter(Boolean).join(' ');
  const email    = document.getElementById('signup-email').value.trim();
  const password = document.getElementById('signup-password').value;
  const confirm  = document.getElementById('signup-confirm').value;
  const roleEl   = document.getElementById('signup-role');
  const role     = roleEl ? roleEl.value : '';

  if (password !== confirm) {
    return showAuthError('signup-error', 'The two passwords are different. Tap Show to check them.');
  }
  if (password.length < 6) {
    return showAuthError('signup-error', 'Password must be at least 6 characters.');
  }

  // The page can redirect as soon as the account exists, before the profile
  // is saved, so keep the answer where ensureUserRecord can pick it up.
  try { if (role) localStorage.setItem('gk_signup_role', role); } catch (e) {}

  const btn = document.getElementById('signup-btn');
  btn.dataset.original = btn.innerHTML;
  setLoading('signup-btn', true, 'Creating account...');
  authBusy = true;

  try {
    const cred = await auth.createUserWithEmailAndPassword(email, password);
    // The account exists from this point on. Name + profile record are
    // best-effort: if either hiccups, still send them in (dashboard.html
    // re-runs ensureUserRecord) rather than show an error for an account
    // that was actually created, which made people try to sign up again
    // and hit "email already in use".
    try { await within(cred.user.updateProfile({ displayName: name }), 5000); } catch (e) { console.warn('updateProfile failed', e); }
    try { await within(GK.ensureUserRecord(cred.user, { displayName: name }), 5000); } catch (e) { console.warn('ensureUserRecord failed', e); }
    window.location.href = postAuthRedirect();
  } catch (err) {
    if (err.code === 'auth/email-already-in-use') {
      // Usually someone trying again after their first go did create the
      // account. If the password is right, sign them in and carry on.
      try {
        const back = await auth.signInWithEmailAndPassword(email, password);
        try { await within(GK.ensureUserRecord(back.user, { displayName: back.user.displayName || name }), 5000); } catch (e) { console.warn('ensureUserRecord failed', e); }
        window.location.href = postAuthRedirect();
        return;
      } catch (e) { /* a different password: show the two ways in, below */ }
    }
    authBusy = false;
    setLoading('signup-btn', false);
    showAuthError('signup-error', friendlyError(err.code));
    tellUs('signup', err.code, email);
    if (err.code === 'auth/email-already-in-use') {
      const el = document.getElementById('signup-error');
      const box = document.createElement('div'), line = document.createElement('div');
      line.textContent = el.textContent; box.appendChild(line);
      try { sessionStorage.setItem('gk_auth_email', email); } catch (e) {}
      [['Sign in', '/login.html'], ['Choose a new password', '/forgot-password.html']].forEach(([text, page]) => {
        const a = document.createElement('a');
        a.className = 'auth-link'; a.href = authLink(page); a.textContent = text;
        a.style.cssText = 'display:inline-block;margin:8px 18px 0 0';
        box.appendChild(a);
      });
      el.replaceChildren(box);
    }
  }
}

/* ─── GOOGLE SIGN IN ─────────────────────────────────────────── */
// Popup first, redirect only as a fallback. Redirect sign-in alone broke on
// Safari (all iPhones) and Firefox: the site lives on glorykidsministry.com
// but Firebase's auth handler is on firebaseapp.com, and those browsers
// block the cross-site storage the redirect round-trip relies on. People
// came back from Google still signed out. A popup started straight from
// the button click isn't popup-blocked; if a browser blocks it anyway
// (auth/popup-blocked), fall back to the redirect, which still works in
// Chrome/Edge.
// Google refuses to sign anyone in from the small browser inside apps like
// Facebook and Instagram, so tell people what to do instead of failing.
const IN_APP_BROWSER = /FBAN|FBAV|Instagram|Pinterest|TikTok|musical_ly|BytedanceWebview|Snapchat|; wv\)/i;
async function signInWithGoogle() {
  clearAuthError('login-error');
  clearAuthError('signup-error');
  if (IN_APP_BROWSER.test(navigator.userAgent)) {
    const msg = 'Google doesn’t allow sign-in inside this app. Open this page in Safari or Chrome, or use your email and password below.';
    showAuthError('login-error', msg);
    showAuthError('signup-error', msg);
    return;
  }
  authBusy = true;
  try {
    const result = await auth.signInWithPopup(googleProvider);
    if (result && result.user) {
      try { await within(GK.ensureUserRecord(result.user), 5000); } catch (e) { console.warn('ensureUserRecord failed', e); }
      window.location.href = postAuthRedirect();
    }
  } catch (err) {
    authBusy = false;
    if (err.code === 'auth/popup-blocked' || err.code === 'auth/operation-not-supported-in-this-environment') {
      try { await auth.signInWithRedirect(googleProvider); return; } catch (e) { err = e; }
    }
    if (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request') return;
    tellUs('login', err.code, '');
    showAuthError('login-error', friendlyError(err.code));
    showAuthError('signup-error', friendlyError(err.code));
  }
}

// Runs on every page load. Resolves to a user only on the page load that
// follows a signInWithRedirect() round-trip; a plain page visit (or a
// visit with no pending redirect) resolves with no user and is a no-op.
async function completeGoogleRedirect() {
  let result;
  try {
    result = await auth.getRedirectResult();
  } catch (err) {
    tellUs('login', err.code, '');
    showAuthError('login-error', friendlyError(err.code));
    showAuthError('signup-error', friendlyError(err.code));
    return;
  }
  if (!result || !result.user) return;
  try { await GK.ensureUserRecord(result.user); } catch (e) { console.warn('ensureUserRecord failed', e); }
  // Navigation off login.html/signup.html is handled by the
  // onAuthStateChanged "isAuthPage && user" redirect below — no need to
  // duplicate it here.
}

/* ─── PASSWORD RESET (request) ──────────────────────────────── */
// Asks our own /api/password-reset to email the link (sent from the Glory
// Kids Gmail address, so it actually reaches inboxes). If the server can't
// send for any reason, fall back to Firebase's built-in reset email so a
// reset is never blocked.
//
// No account enumeration: apart from a malformed address or rate limiting,
// every outcome shows the same "check your email" screen, so the form
// never reveals whether an address has an account.
async function handlePasswordReset(e) {
  e.preventDefault();
  clearAuthError('reset-error');
  const email = document.getElementById('reset-email').value.trim();
  const hp = document.getElementById('reset-hp');
  const btn = document.getElementById('reset-btn');
  if (!btn.dataset.original) btn.dataset.original = btn.innerHTML;
  setLoading('reset-btn', true, 'Sending...');

  let handled = false;
  try {
    const res = await fetch('/api/password-reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, _hp: hp ? hp.value : '' })
    });
    if (res.ok) handled = true;
    else if (res.status === 400 || res.status === 429) {
      setLoading('reset-btn', false);
      showAuthError('reset-error', friendlyError(res.status === 400 ? 'auth/invalid-email' : 'auth/too-many-requests'));
      return;
    }
  } catch (err) { /* network / function unavailable: fall back below */ }

  if (!handled) {
    try {
      await auth.sendPasswordResetEmail(email);
    } catch (err) {
      if (err.code === 'auth/invalid-email' || err.code === 'auth/too-many-requests' || err.code === 'auth/network-request-failed') {
        setLoading('reset-btn', false);
        showAuthError('reset-error', friendlyError(err.code));
        return;
      }
      // anything else (incl. user-not-found): same success screen, see above
    }
  }

  setLoading('reset-btn', false);
  const shown = document.getElementById('reset-sent-to');
  if (shown) shown.textContent = email;
  const sender = document.getElementById('reset-sender');
  if (sender) sender.textContent = handled ? 'hello.glorykids@gmail.com' : 'noreply@glorykidsministries-3d279.firebaseapp.com';
  document.getElementById('reset-form').style.display  = 'none';
  document.getElementById('reset-success').style.display = 'block';
}

function resetTryAgain() {
  document.getElementById('reset-success').style.display = 'none';
  document.getElementById('reset-form').style.display = 'block';
  setLoading('reset-btn', false);
  const input = document.getElementById('reset-email');
  if (input) input.focus();
}

/* ─── PASSWORD RESET (choose new password) — reset-password.html ── */
let _resetCode = null;
let _resetEmail = '';

async function initResetPasswordPage() {
  const show = id => ['rp-loading', 'rp-form', 'rp-invalid', 'rp-done']
    .forEach(x => { const el = document.getElementById(x); if (el) el.style.display = x === id ? 'block' : 'none'; });
  _resetCode = new URLSearchParams(window.location.search).get('oobCode');
  if (!_resetCode) return show('rp-invalid');
  try {
    _resetEmail = await auth.verifyPasswordResetCode(_resetCode);
    document.getElementById('rp-email').textContent = _resetEmail;
    document.getElementById('rp-username').value = _resetEmail;
    show('rp-form');
    document.getElementById('rp-password').focus();
  } catch (err) {
    show('rp-invalid');
  }
}

async function handleNewPassword(e) {
  e.preventDefault();
  clearAuthError('rp-error');
  const pw = document.getElementById('rp-password').value;
  const confirm = document.getElementById('rp-confirm').value;
  if (pw.length < 6) return showAuthError('rp-error', 'Password must be at least 6 characters.');
  if (pw !== confirm) return showAuthError('rp-error', 'Passwords do not match.');

  setLoading('rp-btn', true, 'Saving...');
  authBusy = true; // this page decides where to go next
  try {
    await auth.confirmPasswordReset(_resetCode, pw);
  } catch (err) {
    setLoading('rp-btn', false);
    if (err.code === 'auth/expired-action-code' || err.code === 'auth/invalid-action-code') {
      document.getElementById('rp-form').style.display = 'none';
      document.getElementById('rp-invalid').style.display = 'block';
      return;
    }
    return showAuthError('rp-error', friendlyError(err.code));
  }

  document.getElementById('rp-form').style.display = 'none';
  document.getElementById('rp-done').style.display = 'block';
  try {
    await auth.signInWithEmailAndPassword(_resetEmail, pw);
    const back = takeReturnTo();
    document.getElementById('rp-done-msg').textContent = back ? 'You’re signed in. Taking you back to where you were…' : 'You’re signed in. Taking you to your library…';
    document.getElementById('rp-done-btn').style.display = 'none';
    setTimeout(() => { window.location.href = back ? postAuthRedirect(back) : 'dashboard.html'; }, 1200);
  } catch (err) {
    document.getElementById('rp-done-msg').textContent = 'You can now sign in with your new password.';
  }
}

/* ─── PASSWORD TOGGLE ────────────────────────────────────────── */
function togglePassword(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const showing = input.type === 'text';
  input.type = showing ? 'password' : 'text';
  btn.textContent = showing ? 'Show' : 'Hide';
}

/* ─── PASSWORD STRENGTH ──────────────────────────────────────── */
function checkPasswordStrength(val) {
  const bar = document.getElementById('strength-bar');
  const txt = document.getElementById('strength-text');
  if (!bar || !txt) return;
  let score = 0;
  if (val.length >= 8) score++;
  if (/[A-Z]/.test(val)) score++;
  if (/[0-9]/.test(val)) score++;
  if (/[^A-Za-z0-9]/.test(val)) score++;
  const levels = [
    { label: '', color: 'var(--gray-200)', width: '0%' },
    { label: 'Weak',   color: 'var(--rose)',    width: '25%' },
    { label: 'Fair',   color: 'var(--coral)',   width: '50%' },
    { label: 'Good',   color: 'var(--gold)',    width: '75%' },
    { label: 'Strong', color: 'var(--green)',   width: '100%' },
  ];
  const lvl = levels[score];
  bar.style.width = lvl.width;
  bar.style.background = lvl.color;
  txt.textContent = lvl.label;
  txt.style.color = lvl.color;
}
