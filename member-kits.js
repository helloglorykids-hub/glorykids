/* Members already have the Made to Encounter toolkits, so they see Download instead of a price
   (shop.html and the toolkit pack pages). Everyone else sees the normal shop. */
(function () {
  if (typeof auth === 'undefined' || !auth || !auth.onAuthStateChanged) return;
  var ALL = 'made-to-encounter-toolkit-bundle', KIT = /^made-to-encounter-(?:.+-toolkit|toolkit-bundle)$/, user, ids;
  function button(slug, cls) {
    var b = document.createElement(slug === ALL ? 'a' : 'button');
    b.className = cls; b.textContent = slug === ALL ? 'Open your library' : 'Download';
    if (slug === ALL) { b.href = '/dashboard.html#library'; b.style.cssText = 'display:inline-grid;align-items:center;text-decoration:none'; return b; }
    b.type = 'button';
    b.onclick = function () {
      b.disabled = true; b.textContent = 'Getting it ready';
      user.getIdToken().then(function (t) { return fetch('/api/member-file?curriculum=' + encodeURIComponent(slug) + '&f=0', { headers: { Authorization: 'Bearer ' + t } }) })
        .then(function (r) { if (!r.ok) throw r; return r.json() })
        .then(function (d) { var a = document.createElement('a'); a.href = d.url; a.download = d.name || ''; document.body.append(a); a.click(); a.remove(); b.textContent = 'Downloaded'; note(b, d) })
        .catch(function () { location.href = (window.GK_ROOT || '/') + 'dashboard.html#library' }).then(function () { b.disabled = false });
    };
    return b;
  }
  /* says where the file went, with a link that opens it */
  function note(b, d) {
    var p = b.parentNode.querySelector('.kit-note') || document.createElement('small'), a;
    p.className = 'kit-note'; p.setAttribute('role', 'status'); p.style.cssText = 'flex:1 0 100%;display:block;margin-top:8px';
    p.textContent = 'Your download has started. Look in your Downloads folder.';
    if (d.open) { a = document.createElement('a'); a.href = d.open; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Or open it here'; a.style.cssText = 'text-decoration:underline'; p.append(' ', a) }
    b.after(p);
  }
  function has(slug) { return slug === ALL ? ids.some(function (i) { return KIT.test(i) }) : ids.indexOf(slug) > -1 }
  function draw() {
    if (!ids) return;
    document.querySelectorAll('.buy[data-kit]').forEach(function (x) {
      if (!has(x.dataset.kit)) return;
      x.innerHTML = '<b style="font-size:1.35rem">Included in your Membership</b>'; x.append(button(x.dataset.kit, 'btn')); x.removeAttribute('data-kit');
      document.querySelectorAll('.orjoin,.pki .try,.pki small').forEach(function (n) { n.remove() });
    });
    document.querySelectorAll('.goods li').forEach(function (li) {
      var a = li.querySelector('h3 a'), m = a && /pack\/([^/]+)\//.exec(a.getAttribute('href')), x = li.querySelector('.buy');
      if (!m || !x || x.dataset.mine || !has(m[1])) return;
      x.dataset.mine = 1; x.style.flexWrap = 'wrap'; x.innerHTML = '<b style="font-size:1rem;flex:1 0 100%">Included for you</b>'; x.append(button(m[1], 'add'));
    });
  }
  window.gkMine = function (slug) { return !!(ids && KIT.test(slug) && has(slug)) };
  auth.onAuthStateChanged(function (u) {
    if (!u) return;
    user = u;
    u.getIdToken().then(function (t) { return fetch('/api/member', { headers: { Authorization: 'Bearer ' + t } }) }).then(function (r) { return r.ok ? r.json() : null }).then(function (d) {
      if (!d || !d.membership || !d.membership.active) return;
      ids = d.library.map(function (c) { return c.id }).filter(function (i) { return KIT.test(i) });
      draw(); var g = document.querySelector('.goods'); if (g) new MutationObserver(draw).observe(g, { childList: true });
      if (window.gkMarks) gkMarks();
    }).catch(function () {});
  });
})();
