/* Turns the finished website into what the chat knows. build.js runs this last,
   on the pages listed in the sitemap, so the chat always matches the live site.
   Public pages only: nothing from the member area, the admin or any file. */
'use strict';
const fs = require('fs');
const path = require('path');

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '-', mdash: '-', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', hellip: '...', copy: '©', times: '×' };
const plain = h => String(h || '').replace(/<[^>]+>/g, ' ')
  .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(/x/i.test(e[1]) ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] || m)
  .replace(/\s+/g, ' ').replace(/(\S?)[ \u0001]*\u0001[ \u0001]*(?=(.?))/g, (m, c, next) => !c || /[.!?:;,]/.test(c) || /[a-z]/.test(next) ? c + ' ' : c + '. ').replace(/ ([.,!?])/g, '$1').trim();
const attr = (html, re) => plain((html.match(re) || [])[1] || '');

const kindOf = u => u.startsWith('/free-bible-lessons/') ? 'lesson' : u.startsWith('/pack/') ? 'pack' : u.startsWith('/blog/') ? 'article' : 'page';

/* One page → { u, t, d, k, i, c: [[heading, text], ...] } */
function readPage(html, url) {
  let body = (html.match(/<main[\s\S]*?<\/main>/i) || html.match(/<body[\s\S]*<\/body>/i) || [''])[0];
  body = body.replace(/<(script|style|svg|noscript|form|button|nav|footer|header|template)\b[\s\S]*?<\/\1>/gi, ' ');
  body = body.replace(/<a\b[^>]*class="[^"]*\bbtn\b[^"]*"[^>]*>[\s\S]*?<\/a>/gi, ' ');   // button words aren't facts
  body = body.replace(/<\/(li|p|div|td|dt|dd|h[4-6])>/gi, '\u0001$&');   // so list items don't run together
  const parts = body.split(/<(?=h[1-3][\s>]|summary[\s>])/i), chunks = [];
  for (const part of parts) {
    const m = part.match(/^(h[1-3]|summary)[^>]*>([\s\S]*?)<\/\1>/i);
    const head = m ? plain(m[2]) : '', words = plain(m ? part.slice(m[0].length) : '<' + part);
    if ((!words && !head) || /^comments$/i.test(head)) continue;   // what visitors write is not ours to teach it
    if (!words) { chunks.push([head, '']); continue; }
    for (let at = 0; at < words.length;) {
      let end = Math.min(words.length, at + 1400);
      if (end < words.length) { const stop = words.lastIndexOf('. ', end); if (stop > at + 500) end = stop + 1; }
      chunks.push([head, words.slice(at, end).trim()]); at = end;
    }
  }
  const img = attr(html, /<meta[^>]*property="og:image"[^>]*content="([^"]*)"/i).replace(/^https:\/\/www\.glorykidsministry\.com/, '');
  return {
    u: url, k: kindOf(url), i: img,
    t: attr(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i) || attr(html, /<title[^>]*>([\s\S]*?)<\/title>/i),
    d: attr(html, /<meta[^>]*name="description"[^>]*content="([^"]*)"/i),
    c: chunks.filter(([h, x]) => h || x.length > 20)
  };
}

function build(dir, urls, origin) {
  const pages = [];
  for (const full of urls) {
    const url = decodeURI(full.replace(origin, '')) || '/';
    const tries = [url === '/' ? 'index.html' : url.replace(/^\//, ''), url.replace(/^\//, '') + 'index.html', url.replace(/^\/|\/$/g, '') + '.html', url.replace(/^\/|\/$/g, '') + '/index.html'];
    const file = tries.map(f => path.join(dir, f)).find(f => fs.existsSync(f) && fs.statSync(f).isFile());
    if (file) pages.push(readPage(fs.readFileSync(file, 'utf8'), url));
  }
  return { built: new Date().toISOString().slice(0, 10), pages };
}

module.exports = { build, readPage, plain };
