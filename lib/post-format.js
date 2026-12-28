/* ============================================================
   post-format.js: gives lesson and blog text its new look.
   Used by build.js (baked pages) and blog-post.html (browser), so both
   produce the same page. It never changes words: it only adds classes and
   ids, removes empty lines, and places recommendation links.
   ============================================================ */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.GKPost = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var plain = function (h) { return String(h || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, '’').replace(/\s+/g, ' ').trim(); };
  var slugify = function (t, i) { return t.toLowerCase().trim().replace(/[^\w\s-]/g, '').replace(/\s+/g, '-') || ('section-' + i); };

  /* which box a paragraph belongs in, from the bold words it starts with */
  var LABELS = [
    [/^(say this|say to (the )?kids|tell the kids|leader says)\b/i, 'say'],
    [/^(let[’']?s pray|pray(er)?( together)?|closing prayer|repeat after me)\b/i, 'pray'],
    [/^(ask|ask this|ask the kids|discuss(ion)?( questions)?)\s*:?$/i, 'ask'],
    [/^(supplies|materials|what you need|you(’|')ll need)\b/i, 'need']
  ];
  function labelOf(p) {
    var m = /^\s*(?:<(?:em|span|b)[^>]*>\s*)*<strong[^>]*>([\s\S]*?)<\/strong>/i.exec(p);
    if (!m) return '';
    var t = plain(m[1]).replace(/^[^\w]+/, '');
    for (var i = 0; i < LABELS.length; i++) if (LABELS[i][0].test(t)) return LABELS[i][1];
    return '';
  }

  function format(html) {
    html = String(html || '');
    /* text pasted from other apps brings its own black bars, colours and sizes: keep only bold, italic and alignment */
    html = html.replace(/<(p|span|strong|em|b|i|u|a|li|ul|ol|h[1-6]|blockquote|td|th|br|font|mark|sup|sub)\b([^>]*?)\sstyle=("[^"]*"|'[^']*')([^>]*)>/gi, function (m, t, a, st, z) {
      var keep = st.slice(1, -1).split(';').filter(function (d) { return /^\s*(font-weight|font-style|text-align|text-decoration)\s*:/i.test(d); }).join(';').trim();
      return '<' + t + a + (keep ? ' style="' + keep.replace(/"/g, '') + '"' : '') + z + '>';
    }).replace(/(<(?:font|td|tr|table)\b[^>]*?)\s(?:color|bgcolor|face|size)=("[^"]*"|'[^']*')/gi, '$1');
    html = html.replace(/<p[^>]*>(?:\s|&nbsp;|<br\s*\/?>|<\/?strong>|<\/?em>)*<\/p>/gi, '');
    html = html.replace(/(?:<br\s*\/?>\s*)+((?:<\/(?:em|strong|span)>\s*)*)<\/p>/gi, '$1</p>');
    var n = 0, seen = {};
    html = html.replace(/<h2\b([^>]*)>([\s\S]*?)<\/h2>/gi, function (m, at, inner) {
      var text = plain(inner); if (!text) return '';
      var id = slugify(text, n++); if (seen[id]) id += '-' + n; seen[id] = 1;
      var body = inner.replace(/<\/?(strong|b)(\s[^>]*)?>/gi, '');
      body = body.replace(/^(\s*(?:<[^>]+>)*\s*)(\d{1,2})([).:])\s*/, '$1<i class="n">$2<span class="sr">$3</span></i> ');
      return '<h2 id="' + id + '">' + body + '</h2>';
    });
    /* the overview at the top of a lesson: theme, big truth, key verse */
    html = html.replace(/(<h2 [^>]*>(?:(?!<\/h2>)[\s\S])*?overview(?:(?!<\/h2>)[\s\S])*?<\/h2>)([\s\S]*?)(?=<h2 |$)/i, function (m, h, rest) {
      return h + '<div class="over">' + rest + '</div>';
    });
    html = html.replace(/<p>([\s\S]*?)<\/p>(\s*<(ul|ol)>[\s\S]*?<\/\3>)?/gi, function (m, inner, list) {
      var k = labelOf(inner);
      if (!k) return m;
      if (k === 'ask') return list ? '<div class="ask"><p>' + inner + '</p>' + list + '</div>' : m;
      return '<div class="' + k + '"><p>' + inner + '</p></div>' + (list || '');
    });
    return html;
  }

  /* ---------- recommendations ---------- */
  var STOP = {}; ('a an and are as at be by can do for from free have how in into is it its kids kid children childs childrens child bible lesson lessons sunday school teach teaching teaches that the their them they this to what when where which who why will with without your you our we of on or not just but about guide complete printable pdf activities activity craft crafts games game actually work works really').split(' ').forEach(function (w) { STOP[w] = 1; });
  function words(p) {
    var bag = {}, add = function (t, w) { plain(t).toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).forEach(function (x) { x = x.replace(/(ies)$/, 'y').replace(/(ness|ing|ed|s)$/, ''); if (x.length > 2 && !STOP[x]) bag[x] = Math.max(bag[x] || 0, w); }); };
    add(p.excerpt, 1); add((p.tags || []).join(' '), 2); add(p.title, 3); add(String(p.slug || '').replace(/-/g, ' '), 2);
    return bag;
  }
  function hash(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }
  function rank(post, list) {
    var a = words(post), df = {};
    var bags = list.map(function (p) { var b = words(p); Object.keys(b).forEach(function (k) { df[k] = (df[k] || 0) + 1; }); return b; });
    return list.map(function (p, i) {
      var s = 0; Object.keys(bags[i]).forEach(function (k) { if (a[k]) s += a[k] * bags[i][k] * Math.log(1 + list.length / df[k]); });
      return { p: p, s: s + (hash(String(post.slug) + p.slug) % 100) / 100 };
    }).sort(function (x, y) { return y.s - x.s; }).map(function (x) { return x.p; });
  }
  function href(p) {
    var s = encodeURIComponent(p.slug);
    if (p.category === 'free_lessons') return '/free-bible-lessons/' + s + '/';
    return '/blog/' + (/^(parents|pastors|kidmin)$/.test(p.category) ? p.category : 'parents') + '/' + s + '/';
  }
  var slim = function (p) { return { t: p.title, u: href(p), i: p.featuredImage || '', k: p.category === 'free_lessons' ? 'lesson' : 'article' }; };
  /* { inline: links placed inside the text, next: cards at the end } */
  function recommend(post, all) {
    var rest = (all || []).filter(function (p) { return p.slug && p.slug !== post.slug; });
    var les = rank(post, rest.filter(function (p) { return p.category === 'free_lessons'; })), art = rank(post, rest.filter(function (p) { return p.category !== 'free_lessons'; }));
    var isL = post.category === 'free_lessons';
    var inline = isL ? [les[0], art[0], art[1]] : [art[0], les[0], les[1]];
    var next = isL ? [les[1], les[2], les[3]] : [art[1], art[2], les[2]];
    return { inline: inline.filter(Boolean).map(slim), next: next.filter(Boolean).map(slim) };
  }
  function linkBox(r, title) {
    return '<aside class="recs"><p class="recs__h">' + esc(title) + '</p><ul>' + r.map(function (x) { return '<li><a href="' + esc(x.u) + '">' + esc(x.t) + '</a><span>' + (x.k === 'lesson' ? 'Free lesson' : 'Article') + '</span></li>'; }).join('') + '</ul></aside>';
  }
  /* put the links before the heading about 60% of the way down */
  function withLinks(html, recs, category) {
    if (!recs || !recs.inline || !recs.inline.length) return html;
    var at = [], re = /<h2 /g, m; while ((m = re.exec(html))) at.push(m.index);
    var box = linkBox(recs.inline, category === 'free_lessons' ? 'Teach this next, or read more' : 'You might also like');
    if (at.length < 3) return html + box;
    var i = at[Math.min(at.length - 1, Math.max(2, Math.round(at.length * 0.6)))];
    return html.slice(0, i) + box + html.slice(i);
  }
  function cards(next) {
    return next.map(function (x) { return '<a href="' + esc(x.u) + '" class="related-post-card">' + (x.i ? '<img src="' + esc(x.i) + '" alt="" loading="lazy" decoding="async" />' : '') + '<span class="related-post-card__kind">' + (x.k === 'lesson' ? 'Free lesson' : 'Article') + '</span><span class="related-post-card__title">' + esc(x.t) + '</span></a>'; }).join('');
  }
  /* ============================================================
     The lesson template. Reads the text saved in the admin panel and lays it out:
     key verse and facts, numbered steps, Say / Ask / Pray boxes, supplies, songs,
     question cards. Every word is kept; only layout, step numbers and capitals change.
     ============================================================ */
  var VOIDISH = /^(\s|&nbsp;|\uFEFF|\u200B|<br\s*\/?>|<\/?(strong|em|b|i|u|span)\b[^>]*>)*$/i;
  function empty(h) { return VOIDISH.test(h); }
  function tidy(h) {
    return h.replace(/[\uFEFF\u200B]/g, '').replace(/&nbsp;/g, ' ').replace(/^(\s|<br\s*\/?>)+|(\s|<br\s*\/?>)+$/gi, '')
      .replace(/<(strong|em|b|i|u)\b[^>]*>(\s|<br\s*\/?>)*<\/\1>/gi, ' ').replace(/(<br\s*\/?>\s*)+((?:<\/(?:strong|em|b|i|u)>\s*)*)$/i, '$2').replace(/^((?:<(?:strong|em|b|i|u)>\s*)*)(<br\s*\/?>\s*)+/i, '$1')
      .replace(/^(\s*(?:<(?:strong|em|b|i|u)>)*\s*)(?:💡|👉|⭐️?|✨|\*(?=\s))\s*/u, '$1').replace(/\s{2,}/g, ' ').trim();
  }
  /* top level blocks: h2 h3 p ul ol blockquote, and loose text as p */
  function blocks(html) {
    html = html.replace(/<(strong|em|b|i|u|mark|font)\s[^>]*>/gi, '<$1>').replace(/<\/?(mark|font)>/gi, '');
    html = html.replace(/<div class="key-point"[^>]*>([\s\S]*?)<\/div>/gi, function (m, x) { return '<p data-k="key">' + x.replace(/<\/?p[^>]*>/gi, ' ') + '</p>'; });
    html = html.replace(/<div\b[^>]*>\s*Get the Printable Version of This Lesson[\s\S]*?<button[\s\S]*?<\/button>/i, '');
    html = html.replace(/<(input|button)\b[\s\S]*?(>|<\/button>)/gi, '').replace(/<\/?div\b[^>]*>/gi, '\u0001').replace(/<\/?span\b[^>]*font-weight:\s*(700|bold)[^>]*>([\s\S]*?)<\/span>/gi, '<strong>$2</strong>').replace(/<\/?span\b[^>]*>/gi, '');
    var out = [], re = /<(h[1-6]|p|ul|ol|blockquote|table|figure|iframe|hr|img)\b([^>]*)>/gi, i = 0, m;
    function loose(t) { t.split('\u0001').forEach(function (x) { x = x.replace(/<\/p>/gi, ''); if (!empty(x)) out.push({ t: 'p', h: tidy(x), a: '' }); }); }
    while ((m = re.exec(html))) {
      if (m.index > i) loose(html.slice(i, m.index));
      var tag = m[1].toLowerCase(), end;
      if (tag === 'hr' || tag === 'img') end = re.lastIndex;
      else { var r2 = new RegExp('<(/?)' + tag + '\\b[^>]*>', 'gi'), d = 1, k; r2.lastIndex = re.lastIndex; end = html.length; while ((k = r2.exec(html))) { d += k[1] ? -1 : (tag === 'p' ? 0 : 1); if (d <= 0) { end = r2.lastIndex; break; } } }
      var inner = html.slice(re.lastIndex, end).replace(new RegExp('</' + tag + '>$', 'i'), '').replace(/\u0001/g, ' ');
      if (tag === 'hr') { /* nothing */ } else if (tag === 'img' || tag === 'iframe' || tag === 'table' || tag === 'figure') out.push({ t: 'raw', h: html.slice(m.index, end) });
      else if (!empty(inner)) out.push({ t: tag, h: tag === 'ul' || tag === 'ol' ? inner : tidy(inner), a: m[2] });
      i = re.lastIndex = end;
    }
    if (i < html.length) loose(html.slice(i));
    return out;
  }
  function items(inner) {
    var o = [], re = /<li\b[^>]*>/gi, m;
    while ((m = re.exec(inner))) {
      var r2 = /<(\/?)li\b[^>]*>/gi, d = 1, k, end = inner.length; r2.lastIndex = re.lastIndex;
      while ((k = r2.exec(inner))) { d += k[1] ? -1 : 1; if (!d) { end = k.index; break; } }
      var x = inner.slice(re.lastIndex, end); re.lastIndex = end;
      x = x.replace(/<\/p>\s*<p\b[^>]*>/gi, '<br>').replace(/<\/?p\b[^>]*>/gi, ''); x = tidy(x);
      if (!empty(x)) o.push(x);
    }
    return o;
  }
  var SMALL = /^(a|an|and|as|at|by|for|from|in|of|on|or|the|to|with)$/i;
  function calm(t) { /* LOUD HEADINGS -> Loud Headings */
    return t.split(/(\s+)/).map(function (w, i) {
      var L = w.replace(/&[a-z]+;/g, '').replace(/[^A-Za-z]/g, ''); if (L.length < 2 || L !== L.toUpperCase()) return w;
      if (/^(I|AM|TV|DJ|NIV|NLT|ESV|KJV|II|III)$/.test(L) && !/^AM$/.test(L)) return w;
      if (/&[a-z]+;/i.test(w)) return w;
      if (i && SMALL.test(L) && !/^[\u201C"\u2018(]/.test(w)) return w.toLowerCase();
      return w.toLowerCase().replace(/(^|[^a-z\u2019'])([a-z])/, function (x, a, b) { return a + b.toUpperCase(); }).replace(/([-\/])([a-z])/g, function (x, a, b) { return a + b.toUpperCase(); });
    }).join('');
  }
  function calmIfLoud(t) { var L = plain(t).replace(/[^A-Za-z]/g, ''); var up = L.replace(/[^A-Z]/g, '').length; return up > L.length * 0.55 ? calm(t) : t.replace(/^(PART|DAY|SCENE|STEP|GAME)(?=\s\d)/, function (x) { return calm(x); }).replace(/^([A-Z][A-Z' &;]+[A-Z])(?=:)/, function (x) { return calm(x); }); }
  function kindOf(t) {
    if (/overview/i.test(t)) return 'overview';
    if (/preschool/i.test(t)) return 'preschool';
    if (/final thought/i.test(t)) return 'final';
    if (/take.?home|family challenge/i.test(t)) return 'home';
    if (/question/i.test(t)) return 'questions';
    if (/worship/i.test(t)) return 'worship';
    if (/activation/i.test(t)) return 'activation';
    if (/craft/i.test(t)) return 'craft';
    if (/bible story|sermon|puppet show/i.test(t)) return 'story';
    if (/memory verse activity/i.test(t)) return 'verse';
    if (/\bgame\b/i.test(t)) return 'game';
    if (/object lesson/i.test(t)) return 'object';
    if (/^\W*(closing )?pray(d)?er/i.test(t)) return 'prayer';
    if (/introduction/i.test(t)) return 'intro';
    if (/closing/i.test(t)) return 'closing';
    return '';
  }
  var RAIL = { intro: 'Introduction', game: 'Game', worship: 'Worship', story: 'Bible story', activation: 'Holy Spirit activation', questions: 'Small groups', prayer: 'Prayer', final: 'Final thought', home: 'Take-home', preschool: 'Preschool', verse: 'Memory verse', object: 'Object lesson', closing: 'Closing' };
  function railLabel(kind, title) {
    var m; if (kind === 'craft' && (m = /craft\s*(\d)/i.exec(title))) return 'Craft ' + m[1];
    if (kind === 'craft') return /crafts/i.test(title) ? 'Crafts' : 'Craft';
    if (kind === 'activation' && /craft/i.test(title)) return 'Activation and craft';
    if (RAIL[kind]) return RAIL[kind];
    var s = title.split(/:\s/)[0]; return s.length > 34 ? s.slice(0, 32).replace(/\s\S*$/, '') + '\u2026' : s;
  }
  /* label at the start of a paragraph: "Materials: paper, glue" */
  function lead(h) {
    var m = /^\s*((?:<(?:strong|em|b|i|u)>\s*)+)([\s\S]*?)((?:\s*<\/(?:strong|em|b|i|u)>)+)\s*(:?)\s*/i.exec(h);
    if (!m) { m = /^\s*()((?:say this|ask|materials|supplies|pray(?:er)?|leader tip|preschool tip))()\s*(:)\s*/i.exec(h); if (!m) return null; }
    var lab = plain(m[2]); if (lab.length > 60) return null;
    if (!m[4] && !/:$/.test(lab) && h.length > m[0].length && !/^[\u2014\u2013-]/.test(h.slice(m[0].length))) return null;
    return { label: lab.replace(/\s*:$/, ''), rest: h.slice(m[0].length).trim() };
  }
  var BOX = [
    [/^(say( this)?|say to (the )?kids|tell (the )?kids|leader says)\b/i, 'say'],
    [/^(materials?|supplies|what you need|you[\u2019']?ll need|props?)( needed| list)?( \([^)]*\))?$/i, 'need'],
    [/^(ask( this| as you go| the kids)?|pause and ask|discuss(ion)?( questions)?)$/i, 'ask'],
    [/^(closing |family )?pray(er)?( together| time)?( \([^)]*\))?$|^(kids, )?let[\u2019']s (close our eyes and )?pray/i, 'pray'],
    [/^(leader|teacher|preschool|leader\/parent|extra|bonus)?\s*(tips?|preschool (tips?|adaptation)|adaptation)( for .*)?$|^preschool (tips?|adaptation)$|^how to make worship fun$|^tip for/i, 'tip']
  ];
  function boxOf(l) { for (var i = 0; i < BOX.length; i++) if (BOX[i][0].test(l)) return BOX[i][1]; return ''; }
  function list(b, cls) { var it = items(b.h); if (!it.length) return ''; var tag = b.t === 'ol' ? 'ol' : 'ul'; return '<' + tag + ' class="' + (cls || (tag === 'ol' ? 'steps' : 'dots')) + '">' + it.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</' + tag + '>'; }
  function song(x) {
    x = x.replace(/^\d+[.)]\s*/, '');
    var l = lead(x); if (l && /^(praise|worship)( songs?)?$|^songs?$/i.test(l.label)) return '<li><b>' + esc(l.label) + '</b><span>' + l.rest + '</span></li>';
    var m = /^([\s\S]+?)\s+(?:(?:\u2014|\u2013|-)\s+|(?=by\s))([\s\S]+)$/.exec(x);
    if (m && plain(m[1]).length < 70 && !/<br/i.test(m[1])) { var a = m[1], z = m[2]; if (/<em>/.test(a) !== /<\/em>/.test(a)) { a = a.replace(/<\/?em>/g, ''); z = z.replace(/<\/?em>/g, ''); } return '<li><b>' + a + '</b><span>' + z + '</span></li>'; }
    return '<li><b>' + x + '</b></li>';
  }
  function songish(it) { var n = 0; it.forEach(function (x) { if (/[\u201C\u201D"\u2018]/.test(x) || /\s(\u2014|\u2013|by)\s/.test(x)) n++; }); return n >= it.length * 0.6; }
  /* "- one<br>- two" typed as lines becomes a real list */
  function text(h) {
    var L = h.split(/<br\s*\/?>/i).map(tidy).filter(function (y) { return !empty(y); }), d = /^\s*[-\u2022]\s+/, n = L.filter(function (y) { return d.test(y); }).length;
    if (n < 2) return empty(h) ? '' : '<p>' + tidy(h).replace(/(<br\s*\/?>\s*){2,}/gi, '</p><p>') + '</p>';
    var o = '', open = false; L.forEach(function (y) { if (d.test(y)) { if (!open) { o += '<ul class="dots">'; open = true; } o += '<li>' + y.replace(d, '') + '</li>'; } else { if (open) { o += '</ul>'; open = false; } o += '<p>' + y + '</p>'; } });
    return o + (open ? '</ul>' : '');
  }
  function section(bs, kind) {
    var o = '', i = 0, b, nx, l, k, x;
    while (i < bs.length) {
      b = bs[i]; nx = bs[i + 1]; var isList = nx && (nx.t === 'ul' || nx.t === 'ol');
      if (b.t === 'raw') { o += b.h; i++; continue; }
      if (/^h[1-6]$/.test(b.t)) { o += '<h3>' + b.h.replace(/<\/?(strong|b)>/gi, '') + '</h3>'; i++; continue; }
      if (b.t === 'blockquote') { o += '<blockquote><p>' + b.h.replace(/<\/?p[^>]*>/g, '') + '</p></blockquote>'; i++; continue; }
      if (b.t === 'ul' || b.t === 'ol') {
        var it = items(b.h);
        if (kind === 'questions' && !/qs"/.test(o)) o += list({ t: 'ol', h: b.h }, 'qs');
        else if (kind === 'worship' && it.length && songish(it)) o += '<ol class="songs">' + it.map(song).join('') + '</ol>';
        else o += list(b);
        i++; continue;
      }
      /* paragraphs */
      if (/data-k="key"/.test(b.a || '')) { l = lead(b.h); o += '<div class="say">' + (l ? '<b>' + esc(l.label) + '</b><p>' + tidy(l.rest) + '</p>' : '<p>' + b.h + '</p>') + '</div>'; i++; continue; }
      if (kind === 'questions' && /^\s*(?:<[^>]+>)*\s*[\u2022\u25CF]/.test(b.h)) { var q = []; while (bs[i] && bs[i].t === 'p' && /^\s*(?:<[^>]+>)*\s*[\u2022\u25CF]/.test(bs[i].h)) { q.push('<li>' + bs[i].h.replace(/[\u2022\u25CF]\s*/, '') + '</li>'); i++; } o += '<ol class="qs">' + q.join('') + '</ol>'; continue; }
      if (kind === 'worship' && /<br/i.test(b.h)) { var ls = b.h.split(/<br\s*\/?>/i).map(tidy).filter(function (y) { return !empty(y); }), from = 0; while (from < ls.length && !/^(\d+[.)]\s|[\u201C"])/.test(plain(ls[from]))) from++; if (ls.length - from >= 3) { if (from) o += '<p>' + ls.slice(0, from).join('<br>') + '</p>'; o += '<ol class="songs">' + ls.slice(from).map(song).join('') + '</ol>'; i++; continue; } }
      if (kind === 'worship' && /^[\u201C"][^\u201D"]+[\u201D"]/.test(plain(b.h)) && plain(b.h).length < 110) { var s = []; while (bs[i] && bs[i].t === 'p' && /^[\u201C"][^\u201D"]+[\u201D"]/.test(plain(bs[i].h)) && plain(bs[i].h).length < 110) { s.push(song(bs[i].h)); i++; } o += '<ol class="songs">' + s.join('') + '</ol>'; continue; }
      l = lead(b.h);
      if (kind === 'worship' && l && /^(praise|worship) songs?$/i.test(l.label)) { var w = []; while (bs[i] && bs[i].t === 'p' && (x = lead(bs[i].h)) && /^(praise|worship) songs?$/i.test(x.label)) { w.push(song(bs[i].h)); i++; } o += '<ol class="songs">' + w.join('') + '</ol>'; continue; }
      if (l && (k = boxOf(l.label))) {
        var rest = l.rest, body = ''; i++;
        if (!empty(rest)) body += text(rest);
        if (isList && (k !== 'pray') && (empty(rest) || k === 'need' || k === 'ask' || /:\s*$/.test(plain(rest)))) { body += list(nx, k === 'need' ? 'dots' : ''); i++; }
        else if (empty(rest) && nx && nx.t === 'p' && !lead(nx.h)) { body += '<p>' + nx.h + '</p>'; i++; }
        o += '<div class="' + k + '"><b>' + esc(l.label) + '</b>' + body + '</div>'; continue;
      }
      /* a short line that is all bold is a small heading */
      var t = plain(b.h), bold = !plain(b.h.replace(/<(strong|b)>[\s\S]*?<\/\1>/gi, '').replace(/[:.]/g, ''));
      if (bold && t.length < 72 && !/[.!?]$/.test(t.replace(/["\u201D]$/, '')) || (bold && /^(part|day|scene|game|craft|step)\s*\d/i.test(t) && t.length < 90)) { o += '<h3>' + calmIfLoud(b.h.replace(/<\/?(strong|b|em|i)>/gi, '')).replace(/\s*:\s*$/, '') + '</h3>'; i++; continue; }
      if (kind === 'story' && /^\d\.\s\S.{2,48}$/.test(t) && !/[.!?:,]$/.test(t)) { o += '<h3>' + b.h + '</h3>'; i++; continue; }
      if (kind === 'prayer') { var pr = []; while (bs[i] && bs[i].t === 'p' && !(lead(bs[i].h) && !/[\u201C"]/.test(bs[i].h)) && !/^\W*(leader|instructions?)\b/i.test(plain(bs[i].h))) { pr.push('<p>' + bs[i].h + '</p>'); i++; } if (pr.length) { o += '<div class="pray">' + pr.join('') + '</div>'; continue; } }
      if (kind === 'questions' && isList && /\?$/.test(t) && !/qs"/.test(o)) { nx.h = '<li>' + b.h + '</li>' + nx.h; i++; continue; }
      o += text(b.h); i++;
    }
    return o;
  }
  function facts(bs) { /* Theme: x <br> Big Truth: y */
    var src = bs.map(function (b) { return b.h; }).join('<br>').replace(/<\/?em>/gi, ''), F = [], re = /<strong>\s*((?:theme|big truth|key verses?|key scriptures?|memory verse|bible stor(?:y|ies)|pillar focus|age range|ages?|duration|lesson overview|scripture)[^<:]*?)\s*:?\s*<\/strong>\s*:?/gi, m, at = [];
    while ((m = re.exec(src))) at.push([m.index, re.lastIndex, m[1].trim()]);
    at.forEach(function (a, i) { var v = tidy(src.slice(a[1], i + 1 < at.length ? at[i + 1][0] : src.length).replace(/<\/?strong>/gi, '').replace(/<br\s*\/?>/gi, ' ')); v = v.replace(/\s*[\u2014\u2013-]\s*$/, ''); if (!empty(v)) F.push([a[2], v]); });
    return F;
  }
  function glance(F) {
    var used = -1, q = '', c = '', i, m;
    for (i = 0; i < F.length; i++) if (/^(key verse|memory verse)/i.test(F[i][0]) && /[\u201C\u201D"]/.test(F[i][1])) { m = /^([\s\S]*[\u201D"])\s*(?:[\u2014\u2013-]\s*)?(\(?[1-3]?\s?[A-Z][\s\S]*)$/.exec(F[i][1]); used = i; q = m ? m[1] : F[i][1]; c = F[i][0] + (m ? ': ' + m[2].replace(/^\(([\s\S]*)\)$/, '$1') : ''); if (!/^memory/i.test(F[i][0])) break; }
    if (used < 0) for (i = 0; i < F.length; i++) if (/^big truth/i.test(F[i][0])) { used = i; q = F[i][1]; c = 'Big Truth'; }
    return '<div class="glance">' + (used >= 0 ? '<div class="verse"><p>' + q + '</p><cite>' + c + '</cite></div>' : '') + '<div><dl>' + F.map(function (f, k) { return k === used ? '' : '<div><dt>' + f[0] + '</dt><dd>' + f[1] + '</dd></div>'; }).join('') + '</dl></div></div>';
  }
  var FAQ = [['Are these Sunday School lessons really free?', 'Yes. All 37 lessons are free to read online, and the printable PDF of each lesson is free to download. No credit card is needed. Glory Kids Membership adds a new series every month, with timed plans, crafts, printables, coloring pages and take-home pages.'], ['What ages are these Bible lessons for?', 'Every lesson is written for kids ages 3 to 13. Mixed-age groups work well.'], ['How long does one lesson take to teach?', 'A free lesson is one complete plan. Teaching every part takes about 45 to 60 minutes. Glory Kids Membership lessons are timed for 60, 45 and 30 minutes, so you can choose the length that fits your class.'], ['Can I use these lessons in my church or children\u2019s ministry?', 'Yes. They are written for Sunday School, children\u2019s church, kids Bible clubs, midweek programs, homeschool and family devotions. Print as many copies of the PDF as you need for your own group.']];
  function lesson(raw, recs) {
    var bs = blocks(String(raw || '')), secs = [], cur = { title: '', bs: [] }, seen = {};
    bs.forEach(function (b) {
      var t = plain(b.h), headish = b.t === 'h2' || b.t === 'h1' || (b.t === 'p' && /^\d{1,2}\s*\)\s+\S/.test(t) && kindOf(t.replace(/^\d{1,2}\s*\)\s*/, '')) && t.length < 100 && !plain(b.h.replace(/<(strong|b)>[\s\S]*?<\/\1>/gi, '')));
      if (b.t === 'h2' && !t) return;
      if (headish) { if (cur.title || cur.bs.length) secs.push(cur); cur = { title: b.h.replace(/<\/?(strong|b|em|i|u|br)\b[^>]*>/gi, ' ').replace(/\s+/g, ' ').trim(), bs: [] }; }
      else cur.bs.push(b);
    });
    if (cur.title || cur.bs.length) secs.push(cur);
    var g = '', out = [], toc = [], n = 0;
    if (secs[0] && (kindOf(plain(secs[0].title)) === 'overview' || !secs[0].title)) { var F = facts(secs[0].bs); if (F.length > 1) { g = (secs[0].title ? '<h2 class="sr">' + secs[0].title + '</h2>' : '') + glance(F); secs.shift(); } }
    secs.forEach(function (s) {
      var title = s.title.replace(/^\s*\d{1,2}\s*[).]\s*/, '').replace(/\s*:\s*$/, ''); title = calm(title).replace(/\bPrayder\b/, 'Prayer').replace(/\bJospeh/, 'Joseph');
      var t = plain(title) || 'Lesson', kind = kindOf(t), id = slugify(t.slice(0, 60), n).replace(/-+$/, '');
      if (seen[id]) id += '-' + (n + 1); seen[id] = 1;
      if (!s.bs.length && !/craft/i.test(t)) return;
      /* "Crafts" on its own followed by Craft 1, Craft 2: keep one step */
      if (kind === 'intro' && n > 0 && out.length) { out[out.length - 1].html = out[out.length - 1].html.replace(/<\/section>$/, '<h3>' + title + '</h3>' + section(s.bs, '') + '</section>'); return; }
      n++;
      out.push({ kind: kind, html: '<section id="' + id + '" class="st"><h2><i>' + n + '</i><span>' + title + '</span></h2>' + section(s.bs, kind) + '</section>' });
      toc.push('<li><a href="#' + id + '"><i>' + n + '</i>' + esc(railLabel(kind, t)) + '</a></li>');
    });
    var pray = -1; out.forEach(function (s, i) { if (s.kind === 'prayer') pray = i; }); if (pray < 0) pray = out.length - 1;
    var mid = Math.min(out.length - 1, Math.max(1, Math.round(out.length * 0.6)));
    var box = recs && recs.inline && recs.inline.length ? linkBox(recs.inline, 'Teach this next, or read more') : '';
    var body = out.map(function (s, i) { return s.html + (i === 0 ? '<div id="pdfSlot"></div>' : '') + (i + 1 === mid && box ? box : '') + (i === pray ? '<div id="offerSlot"></div>' : ''); }).join('');
    body += '<section id="faq" class="lfaq"><h2>Frequently Asked Questions</h2>' + FAQ.map(function (f) { return '<details><summary>' + f[0] + '</summary><p>' + f[1] + '</p></details>'; }).join('') + '</section>' +
      '<section id="more" class="agel"><h2>Looking for more?</h2><p>Browse all our <a href="/free-bible-lessons.html">free Bible lessons for kids</a>, or find lessons by age: <a href="/preschool-sunday-school-lessons.html">preschool (3\u20135)</a>, <a href="/sunday-school-lessons-for-ages-6-9.html">ages 6\u20139</a> and <a href="/sunday-school-lessons-for-preteens.html">preteens (10\u201313)</a>. Want a complete multi-week series? See our <a href="/curriculum-packs.html">curriculum packs</a>.</p></section>';
    return { glance: g, body: body, toc: toc.join('') };
  }
  /* "Noah's Ark: Free Sunday School Lesson & Craft": the name large, the rest as a line under it */
  function titleHtml(t) {
    var m = /^(.{3,46}?)(\s\([^)]*\):?\s.*|:\s.*|\s[\u2013\u2014-]\s.*)$/.exec(String(t || ''));
    if (!m) { m = /^(.{3,40}?\bBible Lesson for Kids)(\s-\s.*)$/.exec(t); if (!m) return esc(t); }
    var a = m[1], z = m[2]; var c = ''; if (/^:/.test(z)) { c = '<b class="sr">:</b>'; z = z.slice(1); }
    return esc(a) + c + ' <span>' + esc(z.trim()) + '</span>';
  }
  // What members get with a free lesson, in words. Only names what the lesson really has.
  function extras(post) {
    var n = (post && post.memberFiles || []).filter(function (f) { return f && f.path; }).map(function (f) { return f.name || f.path; });
    if (!n.length || post.category !== 'free_lessons') return null;
    var has = function (r) { return n.some(function (x) { return r.test(x); }); }, l = [];
    if (has(/colou?ring pages/i)) l.push('coloring pages'); else if (has(/colou?r/i)) l.push('coloring page');
    if (has(/craft/i)) l.push('crafts');
    if (has(/family|home|parent/i)) l.push('family guide');
    if (!l.length) l.push('printables');
    var t = l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1] : l[0];
    return { title: t.charAt(0).toUpperCase() + t.slice(1) + ' for this lesson', text: 'Ready to print, and included with Glory Kids Membership.' };
  }
  // The button at the top of an article fits its reader. Parents get the free quiz and
  // church leaders the Church License, unless the article is about something else.
  var OFFERS = {
    quiz: { label: 'Take the free quiz', url: '/made-to-encounter/', close: { title: 'How is Jesus drawing your child close?', text: 'This free quiz for parents helps you notice the ways, and gives you a guide to enjoy with Him together.' } },
    curriculum: { label: 'See the curriculum', url: '/glory-kids-curriculum.html' },
    church: { label: 'See the Church License', url: '/church.html' },
    free: { label: 'Get 37 free lessons', url: '/free-bible-lessons.html' }
  };
  var OFFER_FOR = {
    'christian-curriculum-for-homeschoolers-what-parents-need-to-know': 'curriculum',
    'whats-the-difference-between-bible-curriculum-programs': 'curriculum',
    'best-sunday-school-games-for-kids-25-engaging-games-your-class-will-love': 'curriculum',
    'bible-memory-games-and-activities-kids-love': 'curriculum',
    'how-to-lead-a-kids-bible-club-complete-starter-guide': 'curriculum',
    'age-appropriate-bible-stories-when-to-teach-what': 'curriculum',
    'how-to-volunteer-in-childrens-ministry-your-complete-guide-to-getting-started': 'free'
  };
  function offer(post) {
    if (!post || post.category === 'free_lessons') return OFFERS.free;
    return OFFERS[OFFER_FOR[post.slug] || (post.category === 'parents' ? 'quiz' : /^(pastors|kidmin)$/.test(post.category) ? 'church' : 'free')];
  }
  return { offer: offer, format: format, lesson: lesson, extras: extras, titleHtml: titleHtml, hash: hash, recommend: recommend, withLinks: withLinks, cards: cards, plain: plain };
});
