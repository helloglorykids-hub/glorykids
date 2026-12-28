/* ============================================================
   GLORY KIDS HELPER: the chat on every page
   ============================================================
   This is only the window. The answers come from /api/chat, which
   knows the whole website and, once someone signs in, their own
   account. Sign-in happens here through Firebase, so a password
   never reaches the chat itself.

   Everything shown is written as text, never as HTML, and links
   only ever go to our own pages.
   ============================================================ */
(function () {
  'use strict';
  if (window.GKHelper) return;
  var EMAIL = 'hello.glorykids@gmail.com', KEY = 'gk_helper', root = window.GK_ROOT == null ? '/' : window.GK_ROOT;
  try { localStorage.removeItem('gk_chat_history'); } catch (e) {}   // the old chat kept talks on the computer for good

  var css = `
#gk-chat-btn{position:fixed;right:22px;bottom:22px;z-index:9990;display:flex;align-items:center;gap:10px;min-height:56px;padding:7px 22px 7px 9px;border:0;border-radius:99px;background:#17191C;color:#FFF9ED;font:700 1.0313rem/1.1 Figtree,'Figtree Hold','Segoe UI',sans-serif;cursor:pointer;box-shadow:0 0 0 2px rgba(255,176,0,.55),0 10px 34px rgba(0,0,0,.38),0 0 34px rgba(255,176,0,.28);transition:box-shadow .3s,transform .3s cubic-bezier(.2,.75,.15,1),opacity .2s}
#gk-chat-btn img{width:42px;height:42px;object-fit:contain;display:block}
#gk-chat-btn:hover{transform:translateY(-3px);box-shadow:0 0 0 2px #FFB000,0 14px 40px rgba(0,0,0,.42),0 0 54px rgba(255,176,0,.5)}
#gk-chat-btn:focus-visible,#gk-chat-panel :focus-visible{outline:3px solid #FFB000;outline-offset:3px}
.gkh-on #gk-chat-btn{opacity:0;pointer-events:none}
#gk-chat-panel,#gk-chat-panel *{box-sizing:border-box}
#gk-chat-panel{position:fixed;right:22px;bottom:22px;z-index:9999;width:430px;max-width:calc(100vw - 44px);height:min(700px,calc(100dvh - 44px));display:flex;flex-direction:column;overflow:hidden;border-radius:24px;background:#FFF9ED;color:#06245A;font:500 1.0313rem/1.5 Figtree,'Figtree Hold','Segoe UI',sans-serif;box-shadow:0 30px 90px rgba(0,0,0,.5),0 0 70px rgba(255,176,0,.22);transform-origin:calc(100% - 90px) 100%;visibility:hidden;opacity:0;transform:translateY(26px) scale(.94);transition:opacity .2s,transform .42s cubic-bezier(.2,.75,.15,1),visibility 0s .42s}
#gk-chat-panel.open{visibility:visible;opacity:1;transform:none;transition:opacity .2s,transform .42s cubic-bezier(.2,.75,.15,1)}
.gkh-top{position:relative;flex:none;display:flex;align-items:center;gap:12px;padding:16px 14px 16px 18px;background:radial-gradient(130% 190% at 8% 120%,rgba(255,176,0,.42),transparent 58%),#17191C;color:#FFF9ED}
.gkh-top img{width:50px;height:50px;object-fit:contain;flex:none}
.gkh-top h2{margin:0;font:800 1.32rem/1.12 Fraunces,'Fraunces Hold',Georgia,serif;font-variation-settings:'SOFT' 100,'opsz' 40;color:inherit;letter-spacing:0;text-transform:none}
.gkh-top p{margin:3px 0 0;font-size:.95rem;line-height:1.3;color:#d9d5ca}
.gkh-top div{flex:1;min-width:0}
.gkh-ic{flex:none;display:grid;place-items:center;width:44px;height:44px;border:0;border-radius:50%;background:none;color:inherit;cursor:pointer}.gkh-ic:hover{background:rgba(255,249,237,.14)}
.gkh-log{flex:1;overflow-y:auto;overscroll-behavior:contain;padding:20px 20px 10px;scrollbar-width:thin}
.gkh-log>*{animation:gkh .4s cubic-bezier(.2,.75,.15,1) both}@keyframes gkh{from{opacity:0;transform:translateY(10px)}}
.gkh-me{width:fit-content;max-width:86%;margin:18px 0 14px auto;padding:10px 16px;border-radius:20px 20px 5px 20px;background:#06245A;color:#FFF9ED;white-space:pre-wrap;overflow-wrap:anywhere}
.gkh-a{margin:0 0 14px;overflow-wrap:anywhere}.gkh-a p{margin:0 0 10px}.gkh-a ul,.gkh-a ol{margin:0 0 10px;padding-left:20px}.gkh-a li{margin:4px 0}.gkh-a li::marker{color:#FF4B32}
.gkh-a a{color:#06245A;font-weight:700;text-decoration:underline;text-decoration-color:#FF4B32;text-decoration-thickness:2px;text-underline-offset:3px}.gkh-a a:hover{text-decoration-color:#FFB000}
.gkh-hi{font:800 1.75rem/1.12 Fraunces,'Fraunces Hold',Georgia,serif;font-variation-settings:'SOFT' 100,'opsz' 60;margin:4px 0 8px;text-wrap:balance}
.gkh-ask{display:grid;gap:8px;margin:16px 0 14px}
.gkh-ask button{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:48px;padding:10px 16px;border:0;border-radius:14px;background:#fdeccb;color:#06245A;font:600 1.0313rem/1.3 inherit;font-family:inherit;text-align:left;cursor:pointer;transition:background .2s}
.gkh-ask button:hover{background:#ffdf9f}.gkh-ask button::after{content:'';flex:none;width:9px;height:9px;border:solid #FF4B32;border-width:3px 3px 0 0;transform:rotate(45deg);transition:transform .25s}.gkh-ask button:hover::after{transform:translateX(4px) rotate(45deg)}
.gkh-card{display:flex;align-items:center;gap:14px;margin:0 0 10px;padding:10px;border-radius:16px;background:#fff;color:#06245A;text-decoration:none;box-shadow:0 4px 18px rgba(6,36,90,.1);transition:transform .25s,box-shadow .25s}
.gkh-card:hover{transform:translateY(-2px);box-shadow:0 10px 26px rgba(6,36,90,.18)}.gkh-card img{flex:none;width:74px;height:62px;border-radius:10px;object-fit:cover;background:#fdeccb}
.gkh-card b{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;line-height:1.25}.gkh-card span{display:block;font-size:.95rem;margin-top:3px}
.gkh-btn{display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:48px;padding:10px 24px;border:0;border-radius:99px;background:#FF4B32;color:#17191C;font:800 1.0313rem/1.1 Fraunces,'Fraunces Small Hold',Georgia,serif;font-variation-settings:'SOFT' 100,'opsz' 40;cursor:pointer;text-decoration:none}.gkh-btn:hover{background:#ff6a54}.gkh-btn:disabled{opacity:.6;cursor:progress}
.gkh-btn.two{background:#06245A;color:#FFF9ED}.gkh-btn.two:hover{background:#0d3580}
.gkh-acts{display:flex;flex-wrap:wrap;gap:10px;margin:2px 0 16px}
.gkh-wait{display:flex;align-items:center;gap:12px;margin:0 0 16px}.gkh-wait i{width:16px;height:16px;border-radius:50%;background:#FFB000;animation:gkhl 1.5s ease-in-out infinite}@keyframes gkhl{0%,100%{box-shadow:0 0 0 0 rgba(255,176,0,.5);opacity:.75}50%{box-shadow:0 0 18px 7px rgba(255,176,0,.55);opacity:1}}
.gkh-form{display:flex;flex-wrap:wrap;gap:12px;margin:4px 0 18px;padding:18px;border-radius:18px;background:#fff;box-shadow:0 4px 18px rgba(6,36,90,.1)}.gkh-form>*{flex:1 1 100%}
.gkh-form h3{margin:0;font:800 1.25rem/1.15 Fraunces,'Fraunces Hold',Georgia,serif;font-variation-settings:'SOFT' 100,'opsz' 40;color:inherit}.gkh-form p{margin:0}
.gkh-form label{font-weight:700}.gkh-form input,.gkh-form textarea{display:block;width:100%;margin-top:5px;padding:11px 14px;border:2px solid rgba(6,36,90,.28);border-radius:12px;background:#fff;color:#06245A;font:500 1.0625rem/1.4 Figtree,'Figtree Hold',sans-serif}.gkh-form textarea{min-height:96px;resize:vertical}.gkh-form input:focus,.gkh-form textarea:focus{border-color:#06245A;outline:0}
.gkh-err{color:#b3200b;font-weight:700}.gkh-form .hp{position:absolute;left:-9999px}
.gkh-txt{border:0;background:none;padding:6px 0;color:#06245A;font:700 1rem/1.3 Figtree,'Figtree Hold',sans-serif;text-decoration:underline;text-underline-offset:3px;cursor:pointer;text-align:left}
.gkh-links{display:flex;flex-wrap:wrap;gap:4px 20px}
.gkh-in{flex:none;display:flex;align-items:flex-end;gap:10px;padding:12px 14px 6px;background:#FFF9ED;box-shadow:0 -12px 22px #FFF9ED}
.gkh-in textarea{flex:1;min-width:0;height:50px;max-height:130px;resize:none;padding:12px 18px;border:2px solid rgba(6,36,90,.28);border-radius:25px;background:#fff;color:#06245A;font:500 1.0625rem/1.35 Figtree,'Figtree Hold',sans-serif;scrollbar-width:none}.gkh-in textarea::placeholder{color:#4a526b;opacity:1}.gkh-in textarea:focus{border-color:#06245A;outline:0}
.gkh-in button{flex:none;width:50px;height:50px;border:0;border-radius:50%;display:grid;place-items:center;background:#FF4B32;color:#17191C;cursor:pointer;transition:background .2s,transform .2s}.gkh-in button:hover{background:#ff6a54;transform:scale(1.06)}
.gkh-foot{flex:none;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:0 14px;padding:0 20px 10px;font-size:.95rem;line-height:1.3;color:#3d4763}.gkh-foot .gkh-txt{font-size:.95rem}
@media(max-width:600px){#gk-chat-btn{right:14px;bottom:14px;padding:7px;min-height:58px}#gk-chat-btn span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}#gk-chat-btn img{width:44px;height:44px}
#gk-chat-panel{inset:0;width:100%;max-width:none;height:100dvh;border-radius:0;transform:translateY(40px)}.gkh-top{padding-top:max(14px,env(safe-area-inset-top))}.gkh-foot{padding-bottom:max(10px,env(safe-area-inset-bottom))}html.gkh-on{overflow:hidden}}
@media(max-height:560px){.gkh-foot{display:none}.gkh-in{padding-bottom:12px}}
@media(prefers-reduced-motion:reduce){#gk-chat-panel,#gk-chat-panel *,#gk-chat-btn{animation:none!important;transition:none!important}}
@media print{#gk-chat-btn,#gk-chat-panel{display:none!important}}`;
  var X = '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M4 4l12 12M16 4L4 16"/></svg>';
  var UP = '<svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 18V4M4.5 10.5L11 4l6.5 6.5"/></svg>';

  /* ── small tools ── */
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function btn(cls, text, fn) { var b = el('button', cls, text); b.type = 'button'; b.onclick = fn; return b; }
  function href(u) { return u.charAt(0) === '/' ? root + u.slice(1) : u; }
  function fire() { try { return window.auth || (typeof auth !== 'undefined' ? auth : null); } catch (e) { return null; } }
  function me() { var a = fire(); return (a && a.currentUser) || null; }
  function pageNow() { var c = document.querySelector('link[rel=canonical]'); try { return c ? new URL(c.href).pathname : location.pathname; } catch (e) { return location.pathname; } }
  function track(what) { try { if (window.gtag) window.gtag('event', what); } catch (e) {} }

  /* ── what's been said: kept in this tab only, and only for this person ── */
  var talk = [], owner = '', busy = null;
  function remember() { try { sessionStorage.setItem(KEY, JSON.stringify({ o: owner, t: talk.slice(-12) })); } catch (e) {} }
  function forget() { talk = []; try { sessionStorage.removeItem(KEY); } catch (e) {} }
  (function () { try { var s = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (s && Array.isArray(s.t)) { talk = s.t; owner = s.o || ''; } } catch (e) {} })();

  /* ── the window ── */
  var style = el('style'); style.textContent = css; document.head.appendChild(style);
  var open = el('button'); open.id = 'gk-chat-btn'; open.type = 'button'; open.setAttribute('aria-haspopup', 'dialog'); open.setAttribute('aria-expanded', 'false');
  var em = el('img'); em.src = root + 'images/rd/emblem.webp'; em.alt = ''; open.append(em, el('span', '', 'Need a hand?'));
  var panel = el('div'); panel.id = 'gk-chat-panel'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-labelledby', 'gkh-name');
  var top = el('div', 'gkh-top'), em2 = em.cloneNode(), who = el('div'), name = el('h2', '', 'Glory Kids Helper'), sub = el('p');
  name.id = 'gkh-name'; who.append(name, sub);
  var shut = el('button', 'gkh-ic'); shut.type = 'button'; shut.setAttribute('aria-label', 'Close the chat'); shut.innerHTML = X; top.append(em2, who, shut);
  var log = el('div', 'gkh-log'); log.setAttribute('role', 'log'); log.setAttribute('aria-live', 'polite');
  var form = el('form', 'gkh-in'), box = el('textarea'), send = el('button'); box.rows = 1; box.maxLength = 800; box.placeholder = 'Ask me anything'; box.setAttribute('aria-label', 'Your question');
  send.setAttribute('aria-label', 'Send'); send.innerHTML = UP; form.append(box, send);
  var foot = el('div', 'gkh-foot'), again = btn('gkh-txt', 'Start again', function () { if (busy) busy.abort(); forget(); home(); box.focus(); });
  foot.append(el('span', '', 'I’m an AI, so I can make mistakes.'), again);
  panel.append(top, log, form, foot); document.body.append(open, panel);

  function down(force) { if (force || log.scrollHeight - log.scrollTop - log.clientHeight < 140) log.scrollTop = log.scrollHeight; }
  function hello() { var u = me(); sub.textContent = u ? 'Signed in as ' + (u.displayName || u.email) : 'Lessons, prices and your account'; }

  /* ── our own few marks to real elements: **bold**, [words](/page), lists ── */
  function inline(into, text) {
    var re = /\*\*([^*\n]+)\*\*|\[([^\]\n]+)\]\(([^)\s]+)\)/g, at = 0, m;
    while ((m = re.exec(text))) {
      into.append(text.slice(at, m.index)); at = re.lastIndex;
      if (m[1]) { var b = el('b'); inline(b, m[1]); into.append(b); }
      else if (/^\/(?![/\\])/.test(m[3]) || m[3] === 'mailto:' + EMAIL) { var a = el('a', '', m[2].replace(/\*\*/g, '')); a.href = href(m[3]); into.append(a); }
      else into.append(m[2]);
    }
    into.append(text.slice(at));
  }
  function write(into, text) {
    into.textContent = ''; var list = null, para = null;
    text.split('\n').forEach(function (line) {
      var m = line.match(/^\s*(?:([-*•])|(\d+)[.)])\s+(.*)$/);
      if (m) { var t = m[1] ? 'UL' : 'OL'; if (!list || list.tagName !== t) { list = el(t); into.append(list); } var li = el('li'); inline(li, m[3]); list.append(li); para = null; return; }
      if (!line.trim()) { para = list = null; return; }
      list = null; line = line.replace(/^#{1,4}\s+/, '');
      if (para) para.append(el('br')); else { para = el('p'); into.append(para); }
      inline(para, line);
    });
  }

  /* ── first view ── */
  function starters() {
    var p = location.pathname, h1 = document.querySelector('h1'), title = h1 ? h1.textContent.replace(/\s+/g, ' ').trim().slice(0, 90) : '', u = me();
    if (u) return ['What’s my plan, and when does it renew?', 'What can I teach this week?', 'What have I bought?', 'Find me a lesson on courage'];
    if (/\/free-bible-lessons\/./.test(p) && title) return ['How long does this lesson take?', 'What do I need for it?', 'Make this work for 4 year olds', 'What do members get with it?'];
    if (/\/pack\/./.test(p) && title) return ['What’s in this pack?', 'What ages is it for?', 'Is membership better value?'];
    if (/church/.test(p)) return ['What does the Church License include?', 'How many volunteers can use it?', 'Can we try it first?'];
    return ['Help me find a lesson', 'What do I get with membership?', 'Which is right for my church?', 'Where are my downloads?'];
  }
  function home() {
    log.textContent = ''; var u = me(), nm = u && (u.displayName || '').split(' ')[0];
    log.append(el('p', 'gkh-hi', nm ? 'Hello ' + nm + ', what do you need?' : 'Hello, what do you need?'),
      el('p', 'gkh-a', u ? 'Ask about your account, your lessons or anything on our website.' : 'Ask about any lesson, pack or price. Sign in and I can help with your account too.'));
    var g = el('div', 'gkh-ask');
    starters().forEach(function (s) { var a = Array.isArray(s) ? s : [s, s]; g.append(btn('', a[0], function () { ask(a[1], a[0]); })); });
    log.append(g);
    if (!u) log.append(btn('gkh-txt', 'Sign in', function () { signIn(''); }));
    again.hidden = true; log.scrollTop = 0;
  }
  function draw() {
    if (!talk.length) return home();
    log.textContent = ''; again.hidden = false;
    talk.forEach(function (t) { mine(t.l || t.q); var a = el('div', 'gkh-a'); write(a, t.a); log.append(a); (t.c || []).forEach(card); });
    down(true);
  }
  function mine(t) { log.append(el('div', 'gkh-me', t)); }
  function card(c) {
    if (!/^\/(?![/\\])/.test(c.u)) return;
    var a = el('a', 'gkh-card'), d = el('div'); a.href = href(c.u);
    if (c.i) { var i = el('img'); i.src = /^\//.test(c.i) ? href(c.i) : c.i; i.alt = ''; i.loading = 'lazy'; i.onerror = function () { i.remove(); }; a.append(i); }
    d.append(el('b', '', c.t), el('span', '', c.k === 'pack' ? (c.price ? 'Pack, ' + c.price : 'Pack') : c.k === 'lesson' ? 'Free lesson' : 'Article')); a.append(d); log.append(a);
  }

  /* ── asking ── */
  async function token() { var u = me(); return u ? u.getIdToken() : ''; }
  async function ask(q, label) {
    q = String(q || '').trim(); if (!q || busy) return;
    if (!talk.length) log.textContent = '';
    log.querySelectorAll('.gkh-form,.gkh-acts').forEach(function (x) { x.remove(); });
    again.hidden = false; mine(label || q); track('chat_question');
    var wait = el('div', 'gkh-wait'), a = el('div', 'gkh-a'), text = '', end = null; wait.append(el('i'), el('span', '', 'Looking that up')); log.append(wait); down(true);
    var stop = busy = new AbortController(), uid = (me() || {}).uid || '', due = 0;
    function show() { due = 0; if (stop.signal.aborted) return; if (wait.parentNode && text) wait.replaceWith(a); write(a, text); down(); }
    function got(o) {
      if (o.t) { text += o.t; if (!due) due = requestAnimationFrame(show); }
      if (o.clear) { text = ''; a.textContent = ''; }
      if (o.done || o.error) end = o;
    }
    try {
      var t = await token(), r = await fetch('/api/chat', { method: 'POST', signal: stop.signal, headers: Object.assign({ 'Content-Type': 'application/json' }, t ? { Authorization: 'Bearer ' + t } : {}),
        body: JSON.stringify({ q: q, page: pageNow(), history: talk.slice(-6).map(function (x) { return { q: x.q, a: x.a, s: x.s }; }) }) });
      if (!r.ok || !r.body) { var j = await r.json().catch(function () { return {}; }); end = { error: j.error || 'I can’t answer right now. Please try again in a minute.' }; }
      else {
        var rd = r.body.getReader(), de = new TextDecoder(), buf = '';
        for (;;) { var x = await rd.read(); if (x.done) break; buf += de.decode(x.value, { stream: true }); var lines = buf.split('\n'); buf = lines.pop(); lines.forEach(function (l) { if (l) got(JSON.parse(l)); }); }
        if (!end) end = { error: 'The connection dropped. Please try again.' };
      }
    } catch (e) { if (stop.signal.aborted) { wait.remove(); if (busy === stop) busy = null; return; } end = { error: 'I can’t reach the website right now. Please check your connection and try again.' }; }
    if (busy === stop) busy = null;
    if (((me() || {}).uid || '') !== uid) return;   // they signed out while it was answering
    if (wait.parentNode) wait.replaceWith(a);
    if (end.error) { text = end.error; write(a, text); var f = acts(); f.append(btn('gkh-btn two', 'Try again', function () { a.remove(); var m = log.querySelectorAll('.gkh-me'); if (m.length) m[m.length - 1].remove(); f.remove(); ask(q, label); })); if (end.signin) f.append(btn('gkh-btn', 'Sign in', function () { f.remove(); signIn(q, label); })); down(true); return; }
    write(a, end.a); (end.cards || []).forEach(card);
    talk.push({ q: q, l: label && label !== q ? label : undefined, a: end.a, s: end.s, c: end.cards }); owner = uid; remember();
    if (end.signin) signIn(q, label);
    else if (end.team) { var g = acts(); g.append(btn('gkh-btn', 'Message the team', function () { g.remove(); team(q); })); }
    down(true);
  }
  function acts() { var d = el('div', 'gkh-acts'); log.append(d); return d; }

  /* ── forms ── */
  function field(label, type, nm, ac, val) { var l = el('label', '', label), i = el(type === 'area' ? 'textarea' : 'input'); if (type !== 'area') i.type = type; i.name = nm; if (ac) i.autocomplete = ac; i.required = true; if (val) i.value = val; l.append(i); return l; }
  function sheet(title, words) { log.querySelectorAll('.gkh-form,.gkh-ask').forEach(function (x) { x.remove(); }); var f = el('form', 'gkh-form'), er = el('p', 'gkh-err'); er.setAttribute('role', 'alert'); er.hidden = true; f.append(el('h3', '', title)); if (words) f.append(el('p', '', words)); f.fail = function (t) { er.textContent = t; er.hidden = false; f.append(er); down(true); }; log.append(f); return f; }
  function said(e) { try { return typeof friendlyError === 'function' ? friendlyError(e && e.code) : 'That didn’t work. Please try again.'; } catch (x) { return 'That didn’t work. Please try again.'; } }

  function signIn(q, label) {
    var A = fire(); if (!A || !A.signInWithEmailAndPassword) { location.href = href('/login.html') + '?redirect=' + encodeURIComponent(location.pathname); return; }
    var f = sheet('Sign in', 'Then I can answer questions about your account.'), go = el('button', 'gkh-btn', 'Sign in');
    var g = btn('gkh-btn two', 'Continue with Google', async function () {
      try { var r = await fire().signInWithPopup(googleProvider); try { await GK.ensureUserRecord(r.user); } catch (e) {} f.remove(); entered(q, label); }
      catch (e) { if (!/popup-closed|cancelled-popup/.test((e && e.code) || '')) f.fail(said(e)); }
    });
    var L = el('div', 'gkh-links'), b = '?redirect=' + encodeURIComponent(location.pathname);
    [['Forgot password?', '/forgot-password.html'], ['Create a free account', '/signup.html' + b]].forEach(function (x) { var a = el('a', 'gkh-txt', x[0]); a.href = href(x[1]); L.append(a); });
    f.append(field('Email', 'email', 'email', 'username'), field('Password', 'password', 'password', 'current-password'), go, g, L);
    f.onsubmit = async function (e) {
      e.preventDefault(); go.disabled = true; go.textContent = 'Signing in';
      try { await fire().signInWithEmailAndPassword(f.elements.email.value.trim(), f.elements.password.value); f.remove(); entered(q, label); }
      catch (x) { go.disabled = false; go.textContent = 'Sign in'; f.elements.password.value = ''; f.fail(said(x)); }
    };
    down(true); f.elements.email.focus({ preventScroll: true });
  }
  function entered(q, label) {
    owner = (me() || {}).uid || ''; hello(); track('chat_signin');
    if (q) { talk.pop(); remember(); draw(); if (!talk.length) log.textContent = ''; ask(q, label); }   // answer what they asked before signing in
    else draw();
  }

  function team(q) {
    var u = me(), f = sheet('Message the team', u ? 'We’ll reply to ' + u.email + '.' : 'A real person will reply by email.'), go = el('button', 'gkh-btn', 'Send');
    if (!u) f.append(field('Your name', 'text', 'name', 'name'), field('Email', 'email', 'email', 'email'));
    f.append(field('Your message', 'area', 'text', '', q || '')); f.elements.text.maxLength = 4000;
    var hp = el('input', 'hp'); hp.name = 'website'; hp.tabIndex = -1; hp.autocomplete = 'off'; hp.setAttribute('aria-hidden', 'true');
    f.append(hp, go);
    f.onsubmit = async function (e) {
      e.preventDefault(); go.disabled = true; go.textContent = 'Sending';
      try {
        var t = await token(), E = f.elements, r = await fetch('/api/chat', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, t ? { Authorization: 'Bearer ' + t } : {}),
          body: JSON.stringify({ action: 'message', text: E.text.value, name: E.name && E.name.value ? E.name.value : '', email: E.email ? E.email.value : '', _hp: hp.value, history: talk.slice(-6).map(function (x) { return { q: x.q, a: x.a, s: x.s }; }) }) }), j = await r.json().catch(function () { return {}; });
        if (!r.ok) throw new Error(j.error || 'We couldn’t send that. Please email ' + EMAIL + '.');
        f.remove(); var a = el('div', 'gkh-a'); write(a, 'Sent. We’ll reply to **' + (u ? u.email : E.email.value.trim()) + '**.'); log.append(a); down(true); track('chat_message'); box.focus();
      } catch (x) { go.disabled = false; go.textContent = 'Send'; f.fail(x instanceof TypeError ? 'We couldn’t send that. Please check your connection.' : x.message); }
    };
    down(true); (f.elements.name && f.elements.name.focus ? f.elements.name : f.elements.text).focus({ preventScroll: true });
  }

  /* ── opening and closing ── */
  function show() { check(); hello(); draw(); panel.classList.add('open'); document.documentElement.classList.add('gkh-on'); open.setAttribute('aria-expanded', 'true'); if (matchMedia('(hover:hover)').matches) box.focus({ preventScroll: true }); else shut.focus({ preventScroll: true }); track('chat_open'); }
  function hide() { panel.classList.remove('open'); document.documentElement.classList.remove('gkh-on'); open.setAttribute('aria-expanded', 'false'); open.focus({ preventScroll: true }); }
  open.onclick = show; shut.onclick = hide;
  panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.stopPropagation(); hide(); } });
  function grow() { box.style.height = '50px'; box.style.height = Math.min(130, box.scrollHeight + 4) + 'px'; }
  box.addEventListener('input', grow);
  box.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
  form.onsubmit = function (e) { e.preventDefault(); var q = box.value; if (!q.trim() || busy) return; box.value = ''; grow(); ask(q); };

  /* A talk belongs to one person. Signing out or changing account wipes it. */
  function check() { var id = (me() || {}).uid || ''; if (owner && owner !== id) { if (busy) busy.abort(); forget(); owner = id; if (panel.classList.contains('open')) { hello(); home(); } } }
  function watch() { var A = fire(); if (A && A.onAuthStateChanged) A.onAuthStateChanged(function (u) { if (u === undefined) return; check(); if (panel.classList.contains('open')) { hello(); if (!talk.length && !busy && !log.querySelector('.gkh-form,.gkh-me')) home(); } }); }
  if (fire()) watch(); else document.addEventListener('DOMContentLoaded', watch);

  function settings() { var c = window.GK_CHAT || {}, off = c.on === false; open.hidden = off; open.style.display = off ? 'none' : ''; if (off) panel.classList.remove('open'); if (c.name) name.textContent = String(c.name).slice(0, 40); }
  document.addEventListener('gk-chat-settings', settings); settings();
  window.GKHelper = { open: show, close: hide, ask: function (q) { show(); ask(q); } };
})();
