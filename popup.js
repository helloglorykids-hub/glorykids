/* ============================================================
   popup.js: the website's own popup
   ============================================================
   Controlled from Admin Panel > Website > Popup (saved on site/config
   as `popup`). Until something is saved there, the free lessons
   popup is on. site-settings.js loads this file unless popups are
   switched off, then calls GKPopup.start(cfg.popup).

   Five offers (ITEMS), four designs (LOOKS). The first offer that is on
   and is set to the current page is the one a visitor sees.

   A visitor never sees one when they are signed in, before they scroll,
   while they are typing or have another window open, or again within
   `days` days. On phones every design becomes a small bar at the bottom
   that opens only when tapped, so it never covers the page (Google can
   rank a page lower for that).

   To look at one on any page: ?popup=quiz&look=card
   ============================================================ */
window.GKPopup = (function () {
  var LOOKS = [['book', 'Storybook'], ['night', 'Night light'], ['card', 'Corner card'], ['bar', 'Bottom bar']];
  var PLACES = [['home', 'Homepage'], ['lessons', 'Free lessons'], ['articles', 'Resources and articles'], ['parents', 'Articles for parents'], ['church', 'For Churches'], ['curriculum', 'Curriculum'], ['shop', 'Shop and packs']];
  var WHEN = [['both', 'Halfway down the page, or when they’re leaving'], ['half', 'Halfway down the page'], ['leave', 'When they’re about to leave'], ['time', 'After 30 seconds']];
  var ITEMS = {
    quiz: { name: 'Free quiz for parents', on: false, look: 'night', when: 'both', pages: ['parents'], title: 'How is Jesus drawing your child close?', text: 'Take the free quiz. You’ll get a guide you can enjoy with Him together.', button: 'Take the free quiz', link: '/made-to-encounter/', image: '/images/rd/r-parents.webp' },
    church: { name: 'Church License', on: false, look: 'card', when: 'both', pages: ['church'], title: 'One license for your whole team', text: 'Every leader and volunteer at your church can open every lesson.', button: 'See the Church License', link: '/church.html#pricing', image: '/images/rd/r-church.webp' },
    series: { name: 'New series', on: false, look: 'bar', when: 'time', pages: ['shop'], title: 'New for January: Identity', text: 'Four weeks that help kids know who God says they are.', button: 'See this month’s pack', link: '/this-month.html', image: '/images/rd/jan-w1.jpg' },
    own: { name: 'Your own message', on: false, look: 'card', when: 'both', pages: ['home'], title: '', text: '', button: '', link: '', image: '' },
    lessons: { name: 'Free lessons by email', form: true, on: true, look: 'book', when: 'both', pages: ['home', 'articles', 'parents'], title: '37 free Bible lessons for your kids', text: 'Each one is ready to teach, with a Bible story, a game, small group questions and a prayer.', button: 'Send me the lessons', link: '/free-bible-lessons.html', image: '/images/rd/noah.webp' }
  };
  var ROLES = [['parent', 'Parent or grandparent'], ['homeschool', 'Homeschool parent'], ['church_leader', 'Children’s pastor or ministry leader'], ['volunteer', 'Sunday School teacher or volunteer'], ['school', 'Christian school teacher'], ['other', 'Other']];
  var SEEN = 'gk_popup_seen', DONE = 'gk_popup_done', EMAIL = 'gk_free_library_email', LINK = 'gk_free_library_link';

  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  // Only links to a page or a web address (never javascript:)
  function safe(u) { u = String(u || '').trim(); return /^(https?:\/\/|\/(?!\/)|#|mailto:)/i.test(u) ? u : u && !/^\/|^[^/?#]*:/.test(u) ? '/' + u : ''; }
  function pic(u) { u = String(u || ''); if (/^data:image\/|^blob:/.test(u)) return u; u = safe(u); return u.charAt(0) === '/' && window.GK_ROOT != null ? window.GK_ROOT + u.slice(1) : u; }
  function done() { try { return JSON.parse(get(DONE)) || {}; } catch (e) { return {}; } }

  /* saved settings on top of the ready-made ones */
  function settings(c) {
    c = c || {};
    var out = { on: c.on == null || !!c.on, days: Number(c.days) || 30, items: {} };
    Object.keys(ITEMS).forEach(function (id) {
      var o = {}, s = (c.items || {})[id] || {};
      Object.keys(ITEMS[id]).forEach(function (k) { o[k] = s[k] == null || k === 'name' || k === 'form' ? ITEMS[id][k] : s[k]; });
      o.id = id; out.items[id] = o;
    });
    return out;
  }

  /* which group a page is in; anything not listed here never gets a popup */
  function place(path) {
    var p = path.replace(/^.*\/new-site(?=\/|$)/, '').replace(/index\.html$/, '').replace(/\.html$/, '').replace(/\/+$/, '');
    if (!p) return 'home';
    if (/^\/free-bible-lessons(\/|$)/.test(p)) return 'lessons';
    if (/^\/blog\/parents\//.test(p)) return 'parents';
    if (/^\/blog(\/|$)|^\/blog-|^\/activities$|sunday-school-lessons/.test(p)) return 'articles';
    if (p === '/church') return 'church';
    if (p === '/glory-kids-curriculum' || p === '/comparison') return 'curriculum';
    if (/^\/pack\/|^\/(shop|this-month|curriculum-packs)$/.test(p)) return 'shop';
    return '';
  }

  function user() { try { return (window.auth && window.auth.currentUser) || (typeof auth !== 'undefined' && auth.currentUser) || null; } catch (e) { return null; } }
  function has(it) { return !!done()[it.id] || (it.form && !!(get(EMAIL) || get(LINK))); }
  function ready(it) { return it.on && it.title && it.button && (it.form || safe(it.link)); }
  function pick(s, where) {
    var ids = Object.keys(s.items);
    for (var i = 0; i < ids.length; i++) { var it = s.items[ids[i]]; if (ready(it) && it.pages.indexOf(where) > -1 && !has(it)) return it; }
    return null;
  }
  function busy() {
    var a = document.activeElement, chat = document.getElementById('gk-chat-panel');
    return document.hidden || user() || document.querySelector('dialog[open],#gkflModal.open,#gk-consent-bar,.nav__mobile.open,.gkp') ||
      (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) || (chat && chat.offsetHeight > 0 && getComputedStyle(chat).visibility !== 'hidden');
  }

  function count(id, what) {
    if (typeof window.gtag === 'function') { try { window.gtag('event', what === 'shown' ? 'popup_shown' : 'popup_used', { popup: id }); } catch (e) {} }
    try { fetch('/api/popup-hit', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: id, what: what }) }).catch(function () {}); } catch (e) {}
  }

  var CSS = '.gkp,.gkp *{box-sizing:border-box}.gkp{--e:cubic-bezier(.2,.75,.15,1);--d:Fraunces,"Fraunces Hold",Georgia,serif;--f:Figtree,"Figtree Hold","Segoe UI",sans-serif;border:0;padding:0;margin:auto;color:#06245A;font:500 1.0625rem/1.5 var(--f);text-align:left}' +
    '.gkp h2{font:800 clamp(1.7rem,2.6vw,2.15rem)/1.1 var(--d);font-variation-settings:"SOFT" 100,"opsz" 144;letter-spacing:-.015em;margin:0 0 12px;color:inherit;text-wrap:balance;outline:0}.gkp p{margin:0;max-width:none;color:inherit;font-size:inherit}.gkp img{display:block;width:100%;height:100%;object-fit:cover;max-width:none}' +
    '.gkp-x{position:absolute;z-index:3;top:10px;right:10px;width:46px;height:46px;border:0;border-radius:50%;background:none;color:inherit;font:400 2rem/1 var(--f);cursor:pointer;display:grid;place-items:center;padding:0}.gkp-x:hover{background:rgba(6,36,90,.1)}' +
    '.gkp-b{display:flex;align-items:center;justify-content:center;width:100%;min-height:54px;margin:18px 0 0;padding:10px 24px;border:0;border-radius:99px;background:#FF4B32;color:#17191C;font:800 1.1rem/1.15 var(--d);font-variation-settings:"SOFT" 100,"opsz" 40;text-decoration:none;text-align:center;cursor:pointer;transition:background .25s}.gkp-b:hover{background:#ff6a54;color:#17191C}.gkp-b:disabled{opacity:.6;cursor:progress}' +
    '.gkp :is(a,button,input,select):focus-visible{outline:3px solid #FFB000;outline-offset:3px}' +
    '.gkp form{display:grid;gap:12px;margin:18px 0 0;padding:0;background:none;max-width:none}.gkp form .gkp-b{margin-top:4px}.gkp label{display:block;margin:0;font:700 1rem/1.3 var(--f);color:inherit}.gkp :is(input,select){display:block;width:100%;height:50px;margin:5px 0 0;padding:0 14px;border:2px solid rgba(6,36,90,.32);border-radius:12px;background-color:#fff;color:#06245A;font:600 1.0625rem/1.2 var(--f)}.gkp-s{margin-top:12px!important;font-size:1rem!important}.gkp-e{background:#ffe4de;color:#7a1505;border-radius:12px;padding:11px 14px;font-weight:600}.gkp-e:empty{display:none}' +
    '.gkp::backdrop{background:rgba(10,12,16,.74)}.gkp[open]::backdrop{animation:gkpf .4s both}@keyframes gkpf{from{opacity:0}}@keyframes gkpu{from{opacity:0;transform:translateY(34px)}}' +
    /* Storybook: a cover that opens onto the picture page */
    '.gkp-book{width:min(900px,100% - 48px);max-height:calc(100dvh - 32px);overflow:visible;background:none;perspective:2200px;position:fixed;inset:0}.gkp-book .gkp-in{position:relative;display:grid;grid-template-columns:1fr 1fr;border-radius:8px;box-shadow:0 0 0 9px #7d2a1c,0 34px 90px rgba(0,0,0,.6);animation:gkpr .75s var(--e) both;transform-origin:75% 50%}@keyframes gkpr{from{opacity:0;transform:translateX(-24%) scale(.94)}}' +
    '.gkp-book .gkp-pg{position:relative;background:#FFF9ED;max-height:calc(100dvh - 60px)}.gkp-book .gkp-p{border-radius:4px 0 0 4px;transform-origin:100% 50%;animation:gkpo 1s .12s var(--e) both;overflow:hidden}@keyframes gkpo{from{transform:rotateY(172deg)}}.gkp-book .gkp-p:after,.gkp-book .gkp-t:before{content:"";position:absolute;top:0;bottom:0;width:46px;pointer-events:none;z-index:1}.gkp-book .gkp-p:after{right:0;background:linear-gradient(90deg,transparent,rgba(40,20,0,.42))}.gkp-book .gkp-t:before{left:0;background:linear-gradient(270deg,transparent,rgba(60,35,0,.2))}' +
    '.gkp-book .gkp-t{border-radius:0 4px 4px 0;padding:46px 38px 34px 44px;overflow:auto;display:flex;flex-direction:column;justify-content:center;min-height:min(500px,calc(100dvh - 60px))}.gkp-book .gkp-t>*{flex:none}.gkp-book .gkp-p img{position:absolute;inset:0}' +
    /* Night light: the picture glows in the dark */
    '.gkp-night{width:min(540px,100% - 40px);max-height:calc(100dvh - 32px);overflow:auto;background:#17191C;color:#FFF9ED;border-radius:24px;box-shadow:0 30px 100px rgba(0,0,0,.7);animation:gkpu .6s var(--e) both;position:fixed;inset:0;height:fit-content}.gkp-night .gkp-p{position:relative;height:clamp(150px,30vh,250px);margin:22px 22px 0}.gkp-night .gkp-p img{position:relative;border-radius:14px}.gkp-night .gkp-p .gkp-g{position:absolute;inset:0;filter:blur(34px) saturate(1.7);opacity:.9;animation:gkpg 1.8s .25s var(--e) both}@keyframes gkpg{from{opacity:0;transform:scale(.8)}}' +
    '.gkp-night .gkp-t{position:relative;padding:26px 32px 30px}.gkp-night .gkp-x{background:rgba(23,25,28,.82);top:32px;right:32px}.gkp-night .gkp-x:hover{background:#17191C}.gkp-night h2{color:#FFB000}.gkp-night :is(input,select){border-color:transparent;background-color:#FFF9ED}' +
    /* Corner card */
    '.gkp-card{position:fixed;z-index:990;left:24px;bottom:24px;width:360px;max-height:calc(100dvh - 110px);overflow:auto;background:#FFF9ED;border-radius:20px;box-shadow:0 18px 60px rgba(0,0,0,.42);animation:gkpu .7s var(--e) both}.gkp-card .gkp-p{height:168px}.gkp-card .gkp-p img,.gkp-sheet .gkp-p img{object-position:50% 18%}.gkp-card .gkp-t{padding:20px 24px 24px}.gkp-card h2{font-size:1.55rem;margin-bottom:8px}.gkp-card .gkp-x{background:#FFF9ED;color:#06245A}.gkp-card .gkp-x:hover{background:#fff}.gkp-card:not(:has(.gkp-p)) h2{padding-right:38px}' +
    /* Bottom bar, and every design on a phone */
    '.gkp-bar{position:fixed;z-index:10000;left:0;right:0;bottom:0;background:#FFB000;color:#17191C;animation:gkpb .6s var(--e) both}@keyframes gkpb{from{transform:translateY(100%)}}.gkp-bar .gkp-t{width:min(1160px,100% - 40px);margin:auto;display:flex;align-items:center;gap:12px 28px;padding:14px 60px 14px 0}.gkp-bar .gkp-t>div{flex:1}.gkp-bar h2{font-size:1.35rem;margin:0}.gkp-bar .gkp-b{width:auto;margin:0;flex:none;background:#17191C;color:#FFF9ED}.gkp-bar .gkp-b:hover{background:#30343a;color:#FFF9ED}.gkp-bar .gkp-x{top:50%;right:14px;transform:translateY(-50%)}' +
    '.gkp-ph .gkp-t{width:100%;padding:12px 56px calc(12px + env(safe-area-inset-bottom)) 16px;gap:8px 12px;flex-wrap:wrap}.gkp-ph .gkp-t>div{flex:1 1 150px}.gkp-ph h2{font-size:1.1rem;line-height:1.2}.gkp-ph .gkp-t p{display:none}.gkp-ph .gkp-b{min-height:46px;padding:8px 18px;font-size:1rem}.gkp-ph .gkp-x{right:6px}' +
    '.gkp-sheet{width:100%;max-width:100%;margin:auto 0 0;max-height:calc(100dvh - 24px);overflow:auto;background:#FFF9ED;border-radius:22px 22px 0 0;animation:gkpb .5s var(--e) both;position:fixed;inset:auto 0 0}.gkp-sheet .gkp-p{height:130px}.gkp-sheet .gkp-t{padding:22px 20px calc(24px + env(safe-area-inset-bottom))}.gkp-sheet h2{font-size:1.6rem}.gkp-sheet .gkp-x{background:#FFF9ED}' +
    '.gkp-try{max-width:390px;margin-inline:auto}' +
    'body:has(>.gkp-bar:not(.gkp-try)) #gk-chat-btn{bottom:104px;transition:bottom .4s}@media(max-width:760px){.gkp-book{width:min(560px,100% - 40px)}.gkp-book .gkp-in{grid-template-columns:1fr}.gkp-book .gkp-p{display:none}.gkp-book .gkp-t{padding-inline:32px}}@media(max-height:640px){.gkp-book .gkp-t{justify-content:flex-start;padding-block:30px 24px}.gkp-night .gkp-p{height:120px}}' +
    '@media(prefers-reduced-motion:reduce){.gkp,.gkp *,.gkp::backdrop{animation:none!important;transition:none!important}}@media print{.gkp{display:none!important}}';

  var el = null, last = null;
  function close() { if (!el) return; var x = el; el = null; if (x.open && x.close) x.close(); x.remove(); if (last && last.focus && document.contains(last)) last.focus({ preventScroll: true }); last = null; }

  function form(it) {
    return '<form novalidate><p class="gkp-e" role="alert"></p><label>First name<input name="firstName" autocomplete="given-name" maxlength="60" required></label><label>Email<input name="email" type="email" autocomplete="email" maxlength="254" required></label><label>I am a<select name="role" required><option value="">Choose one</option>' +
      ROLES.map(function (r) { return '<option value="' + r[0] + '">' + r[1] + '</option>'; }).join('') + '</select></label><button class="gkp-b">' + esc(it.button) + '</button></form><p class="gkp-s">It’s free, and you can unsubscribe any time.</p>';
  }
  function link(it) { return '<a class="gkp-b" data-use href="' + esc(safe(it.link)) + '">' + esc(it.button) + '</a>'; }

  /* o: look, phone (true = phone layout), open (form already open), test (nothing is saved, sent or counted) */
  function show(it, o) {
    o = o || {}; close();
    if (!document.getElementById('gkp-css')) { var st = document.createElement('style'); st.id = 'gkp-css'; st.textContent = CSS; document.head.appendChild(st); }
    var phone = o.phone == null ? matchMedia('(max-width:640px)').matches : o.phone, look = o.look || it.look;
    if (phone) look = o.open ? 'sheet' : 'bar'; else if (look === 'bar' && o.open) look = 'night';
    if (!phone && !/^(book|night|card|bar)$/.test(look)) look = 'book';
    var modal = look === 'book' || look === 'night' || look === 'sheet', im = look !== 'bar' && pic(it.image);
    var a = document.createElement(modal ? 'dialog' : 'aside');
    a.className = 'gkp gkp-' + look + (phone && look === 'bar' ? ' gkp-ph' : '') + (o.test && phone ? ' gkp-try' : '');
    a.setAttribute('aria-labelledby', 'gkp-h');
    var text = it.text ? '<p>' + esc(it.text) + '</p>' : '', opens = it.form && !o.open && (look === 'bar' || look === 'card');
    var act = opens ? '<button class="gkp-b" data-open>' + esc(look === 'bar' && phone ? 'Get them free' : it.button) + '</button>' : it.form ? form(it) : link(it);
    var x = '<button class="gkp-x" aria-label="Close">&times;</button>', h = '<h2 id="gkp-h" tabindex="-1">' + esc(it.title) + '</h2>';
    var p = im ? '<div class="gkp-p gkp-pg">' + (look === 'night' ? '<img class="gkp-g" src="' + esc(im) + '" alt="">' : '') + '<img src="' + esc(im) + '" alt=""></div>' : '';
    if (look === 'book' && !im) look = 'night', a.className = a.className.replace('gkp-book', 'gkp-night');
    a.innerHTML = '<div class="gkp-in">' + p + '<div class="gkp-t gkp-pg">' + (look === 'bar' ? '<div>' + h + text + '</div>' : h + text) + act + '</div>' + x + '</div>';
    last = modal ? document.activeElement : null; document.body.appendChild(a); el = a;
    if (modal) { a.showModal(); a.querySelector('h2').focus({ preventScroll: true }); a.addEventListener('close', function () { if (el === a) close(); }); }
    a.addEventListener('click', function (e) {
      if (e.target === a && modal || e.target.closest('.gkp-x')) return close();
      if (e.target.closest('[data-open]')) { if (look === 'card') { e.target.closest('[data-open]').outerHTML = form(it); if (innerHeight < 800 && a.querySelector('.gkp-p')) a.querySelector('.gkp-p').remove(); wire(a, it, o); a.querySelector('input').focus(); } else { show(it, { phone: phone, look: look, open: true, test: o.test }); } return; }
      if (e.target.closest('[data-use]')) { if (o.test) { e.preventDefault(); e.stopPropagation(); return close(); } if (!it.form) { var d = done(); d[it.id] = 1; set(DONE, JSON.stringify(d)); count(it.id, 'used'); } }
    });
    if (!modal) a.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    wire(a, it, o);
    return a;
  }

  function wire(a, it, o) {
    var f = a.querySelector('form'); if (!f || f.__w) return; f.__w = 1;
    f.addEventListener('submit', function (e) {
      e.preventDefault(); e.stopPropagation();
      var err = f.querySelector('.gkp-e'), b = f.querySelector('.gkp-b'), v = function (n) { return f.elements[n].value.trim(); };
      var bad = !v('firstName') ? ['firstName', 'Please add your first name.'] : !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v('email')) ? ['email', 'Please check your email address.'] : !v('role') ? ['role', 'Please choose who you are.'] : null;
      if (bad) { err.textContent = bad[1]; f.elements[bad[0]].focus(); return; }
      err.textContent = ''; b.disabled = true; b.textContent = 'One moment…';
      var utm = window.GK_UTM || {}, email = v('email');
      (o.test ? Promise.resolve({ ok: true }) : fetch('/api/mailerlite', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'signup-nudge', email: email, name: v('firstName'), role: v('role'), source: 'Popup: ' + location.pathname, redirect: '/free-bible-lessons.html', utm_source: utm.utm_source || '', utm_medium: utm.utm_medium || '', utm_campaign: utm.utm_campaign || '' }) }).then(function (r) { return r.json(); }))
        .then(function (r) {
          if (!r || !r.ok) throw new Error();
          if (!o.test) { set(EMAIL, email); count(it.id, 'used'); if (window.gkTrack) window.gkTrack('Lead', { form: 'popup' }); }
          var t = f.parentNode; t.innerHTML = '<h2 id="gkp-h" tabindex="-1">Your lessons are open</h2><p>You can use every free lesson on this device now. We’ll email you the link too.</p><a class="gkp-b" data-use href="' + esc(safe(it.link)) + '">See the free lessons</a>'; t.querySelector('h2').focus();
        }).catch(function () { b.disabled = false; b.textContent = it.button; err.textContent = 'That didn’t work. Please check your internet and try again.'; });
    });
  }

  function start(cfg) {
    var s = settings(cfg), where = place(location.pathname), q = new URLSearchParams(location.search), t = q.get('popup');
    if (t && s.items[t]) { show(s.items[t], { look: q.get('look'), test: true }); return; }
    if (!s.on || !where || Date.now() - Number(get(SEEN) || 0) < s.days * 864e5) return;
    var it = pick(s, where); if (!it) return;
    var t0 = Date.now(), fired = false, touch = matchMedia('(hover:none)').matches, when = it.when === 'leave' && touch ? 'half' : it.when;
    function go() {
      if (fired || Date.now() - t0 < 8000 || busy()) return false;
      if (!(it = pick(s, where))) { off(); return false; }
      off(); set(SEEN, Date.now()); show(it); count(it.id, 'shown'); return true;
    }
    function half() { var d = document.documentElement; return scrollY > 300 && scrollY + innerHeight / 2 >= d.scrollHeight / 2; }
    function out(e) { if (e.clientY <= 0 && !e.relatedTarget) go(); }
    function off() { fired = true; clearInterval(timer); document.removeEventListener('mouseout', out); }
    // Checked once a second, so a visitor who is typing or has a window open simply gets it a little later
    var timer = setInterval(function () { if (when === 'time' ? Date.now() - t0 >= 30000 : when !== 'leave' && half()) go(); }, 1000);
    if (when === 'both' || when === 'leave') document.addEventListener('mouseout', out);
  }

  return { LOOKS: LOOKS, PLACES: PLACES, WHEN: WHEN, settings: settings, place: place, pick: pick, safe: safe, pic: pic, show: show, close: close, start: start };
})();
