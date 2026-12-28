/* Landing interactions: collection tint + expand, crayon drawings, walking trail, pop-up book. */
import { settle } from './print-settle.js';

const root = document.documentElement;
settle();

/* ---- Collections: hover/focus tints the page; click expands ---- */
const grid = document.getElementById('coll-grid');
if (grid) {
  const setTint = slug => slug ? root.style.setProperty('--tint-accent', `var(--${slug})`) : root.style.removeProperty('--tint-accent');
  grid.querySelectorAll('.coll').forEach(card => {
    const slug = card.dataset.tint;
    card.addEventListener('pointerenter', () => setTint(slug));
    card.addEventListener('focusin', () => setTint(slug));
    const btn = card.querySelector('.coll__btn');
    const panel = document.getElementById(btn.getAttribute('aria-controls'));
    card.querySelector('.coll__art')?.addEventListener('click', () => btn.click()); // pointer convenience; the button is the control
    btn.addEventListener('click', () => {
      const open = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', String(open));
      panel.hidden = !open;
      card.dataset.open = String(open);
      if (open) setTint(slug);
    });
  });
  grid.addEventListener('pointerleave', () => {
    const open = grid.querySelector('.coll[data-open="true"]');
    setTint(open ? open.dataset.tint : null);
  });
  // Leaving the section clears the tint so it never bleeds into other sections.
  new IntersectionObserver(([e]) => { if (!e.isIntersecting) setTint(null); }, { threshold: 0 })
    .observe(grid.closest('section'));
}

const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const heroImg = document.querySelector('.hero__print img');
const ART = heroImg ? heroImg.src.replace(/way-[^/]*$/, '') : '/made-to-encounter/art/';
const inView = (el, fn, opt) => {
  const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); fn(); } }, opt);
  io.observe(el);
};
if (!still) root.classList.add('js-anim');
document.querySelectorAll('.mean__prayer, .final__kids').forEach(el => {
  [...el.children].forEach((c, i) => c.style.setProperty('--i', i));
  inView(el, () => el.classList.add('is-in'), { threshold: .3 });
});

/* ---- Hero: pick a guide and its drawing comes to the front ---- */
const pick = document.getElementById('hero-pick');
if (pick && heroImg) {
  const btns = [...pick.querySelectorAll('button')];
  const note = document.getElementById('hero-note');
  const art = heroImg.closest('.hero__art');
  let front = heroImg.closest('.hero__print'), now = 'dreamer', timer = 0, turns = 0;
  const card = way => document.querySelector(`.coll[data-tint="${way}"]`);
  let want = now;
  const show = async way => {
    if (way === want) return;
    want = way;
    const pre = new Image(); pre.src = `${ART}way-${way}.webp`;
    await pre.decode().catch(() => {});
    if (want !== way) return;
    const c = card(way), src = c.querySelector('.coll__art');
    const next = front.cloneNode(true), img = next.querySelector('img');
    ['src', 'srcset'].forEach(a => img.setAttribute(a, img.getAttribute(a).replaceAll(`way-${now}`, `way-${way}`)));
    img.alt = src.alt; now = way;
    btns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.way === way)));
    note.querySelector('strong').textContent = c.querySelector('.coll__name').textContent;
    note.querySelector('span').textContent = c.querySelector('.coll__sense').textContent;
    const old = front;
    if (still) { old.replaceWith(next); front = next; return; }
    art.querySelectorAll('.hero__print--under').forEach(x => x.remove());
    old.before(next); old.classList.add('hero__print--under'); old.style.zIndex = 2; front = next;
    old.animate([{ transform: 'rotate(1.6deg)' }, { transform: 'translate(46%, -10%) rotate(16deg)', opacity: 1, offset: .7 }, { transform: 'translate(60%, 0) rotate(22deg)', opacity: 0 }], { duration: 560, easing: 'ease-in', fill: 'forwards' }).onfinish = () => old.remove();
  };
  const stop = () => { clearInterval(timer); timer = 0; };
  btns.forEach(b => b.addEventListener('click', () => { stop(); turns = 9; show(b.dataset.way); }));
  /* Once round the six, then it rests. */
  if (!still) new IntersectionObserver(([e]) => {
    stop();
    if (e.isIntersecting && turns < 6) timer = setInterval(() => {
      if (document.hidden) return;
      const i = btns.findIndex(b => b.dataset.way === now);
      show(btns[(i + 1) % 6].dataset.way);
      if (++turns >= 6) stop();
    }, 3200);
  }, { threshold: .4 }).observe(art);
}

/* ---- Crayon: drawings colour themselves in the first time they're seen ---- */
if (!still && 'IntersectionObserver' in window) {
  const NS = 'http://www.w3.org/2000/svg';
  let id = 0;
  const colour = (img, line) => {
    const w = +img.getAttribute('width'), h = +img.getAttribute('height'), m = `crayon-${id++}`;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', `crayon ${img.classList.contains('coll__art') ? 'coll__art print__img' : ''}`);
    let d = `M-60 ${h * .12}`;
    for (let i = 1, n = 9; i <= n; i++) d += i % 2 ? ` L${w * i / n * 1.25 + 40} -60` : ` L-60 ${h * i / n * 1.25 + 60}`;
    for (let i = 1, n = 9; i <= n; i++) d += i % 2 ? ` L${w + 60} ${h * i / n - 60}` : ` L${w * i / n - 40} ${h + 60}`;
    svg.innerHTML = `<mask id="${m}" maskUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#fff"/><path d="${d}" pathLength="1" fill="none" stroke="#000" stroke-width="${w * .24}" stroke-linejoin="round"/></mask><image href="${line}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" mask="url(#${m})"/>`;
    const ready = new Promise(ok => { const t = new Image(); t.onload = () => ok(true); t.onerror = () => ok(false); t.src = line; });
    img.after(svg);
    inView(img, async () => {
      if (!await ready) return svg.remove();
      setTimeout(() => { svg.classList.add('is-on'); setTimeout(() => svg.remove(), 2100); }, 250);
    }, { threshold: .4 });
  };
  document.querySelectorAll('.coll__art, [data-line]').forEach(img => inView(img, () =>
    colour(img, img.dataset.line ? img.src.replace('.webp', '-line.webp') : img.src.replace(/way-(\w+)-640/, 'line-$1')), { rootMargin: '700px' }));
}

/* ---- How it works: a child walks the trail as you scroll ---- */
const walk = document.getElementById('walk');
if (walk) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = walk.querySelector('svg'), child = walk.querySelector('.walk__child'), door = walk.querySelector('.walk__door');
  const steps = [...walk.querySelectorAll('.walk__step')];
  let path, len = 0, at = [], prints = [], cur = 0, raf = 0, wide = false;
  const seg = (a, b) => wide
    ? `C${a.x + (b.x - a.x) * .45} ${a.y} ${b.x - (b.x - a.x) * .45} ${b.y} ${b.x} ${b.y}`
    : `C${a.x + 16} ${a.y + (b.y - a.y) / 3} ${b.x - 16} ${b.y - (b.y - a.y) / 3} ${b.x} ${b.y}`;
  const build = () => {
    const box = walk.getBoundingClientRect(); wide = innerWidth >= 900;
    const pts = steps.map(s => { const n = s.querySelector('.walk__no'); let x = 0, y = 0, e = n; while (e && e !== walk) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; } return { x: x + n.offsetWidth / 2, y: y + (wide ? 4 : n.offsetHeight / 2) }; });
    const dx = door.offsetLeft, dy = door.offsetTop, dw = door.offsetWidth, dh = door.offsetHeight;
    pts.unshift(wide ? { x: 30, y: pts[0].y + 60 } : { x: pts[0].x, y: 96 });
    pts.push({ x: dx + dw * .3, y: dy + dh * (wide ? .97 : .95) });
    svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`); svg.innerHTML = '';
    path = document.createElementNS(NS, 'path'); path.setAttribute('fill', 'none');
    at = []; let d = `M${pts[0].x} ${pts[0].y}`;
    for (let i = 1; i < pts.length; i++) { d += seg(pts[i - 1], pts[i]); path.setAttribute('d', d); at.push(path.getTotalLength()); }
    len = at[at.length - 1]; prints = [];
    for (let l = 14, i = 0; l < len - 20; l += wide ? 25 : 21, i++) {
      const p = path.getPointAtLength(l), q = path.getPointAtLength(l + 2), a = Math.atan2(q.y - p.y, q.x - p.x), o = i % 2 ? 7 : -7;
      if (at.slice(0, 3).some(x => Math.abs(x - l) < 44)) continue;
      const e = document.createElementNS(NS, 'ellipse');
      e.setAttribute('rx', 8); e.setAttribute('ry', 4.6);
      e.setAttribute('transform', `translate(${p.x - Math.sin(a) * o} ${p.y + Math.cos(a) * o}) rotate(${a * 57.3})`);
      svg.append(e); prints.push([l, e]);
    }
    draw(cur);
  };
  const draw = t => {
    const l = t * len, p = path.getPointAtLength(l), w = child.offsetWidth, h = child.offsetHeight;
    child.style.transform = `translate(${p.x - w * .5}px, ${p.y - h}px) rotate(${still ? 0 : Math.sin(l / 13) * 3.5}deg)`;
    prints.forEach(([x, e]) => e.classList.toggle('on', x < l));
    steps.forEach((s, i) => s.classList.toggle('on', l >= at[i] - 24));
  };
  const target = () => {
    const r = walk.getBoundingClientRect(), v = innerHeight;
    const t = wide ? (v * .72 - r.top) / (v * .6) : (v * .62 - r.top) / (r.height * .92);
    return Math.max(0, Math.min(.97, t));
  };
  const tick = () => { const g = target(); cur += (g - cur) * .12; if (Math.abs(g - cur) < .001) cur = g; draw(cur); raf = cur === g ? 0 : requestAnimationFrame(tick); };
  const go = () => { if (!raf) raf = requestAnimationFrame(tick); };
  if (still) cur = .97;
  build();
  new ResizeObserver(build).observe(walk);
  door.addEventListener('load', build); child.addEventListener('load', build);
  if (!still) { addEventListener('scroll', go, { passive: true }); go(); }
}

/* ---- Pop-up book: pick a guide, then lift it up and turn its pages ---- */
const pop = document.getElementById('pop');
if (pop) {
  const tabs = [...document.querySelectorAll('#pop-tabs button')], toc = [...document.querySelectorAll('.toc button')];
  const el = id => document.getElementById(id);
  const book = el('book'), prev = el('book-prev'), next = el('book-next'), out = el('book-out'), back = el('book-back');
  const leaves = [...book.querySelectorAll('.leaf')], imgs = [...book.querySelectorAll('img')], cut = pop.querySelector('.pop__cut');
  const one = matchMedia('(max-width: 699px)');           // phones read one page at a time
  let g = 'explorer', page = 0, s = 1, run = 0;           // page 0 = the pop-up
  const name = () => `The ${tabs.find(t => t.dataset.guide === g).textContent}`;
  const load = src => new Promise(ok => { const i = new Image(); i.onload = i.onerror = ok; i.src = src; });
  const shown = () => !page ? [] : one.matches || page === 1 || page === 6 ? [page] : [2 * s, 2 * s + 1];
  const render = () => {
    const was = s; s = page ? Math.floor(page / 2) : 1;
    leaves.forEach((leaf, i) => {
      const f = i < s;
      leaf.dataset.flipped = String(f);
      leaf.style.setProperty('--z', `${f ? i + 1 : 3 - i}px`);
      leaf.style.setProperty('--d', `${(s > was ? Math.max(0, i - was) : Math.max(0, was - 1 - i)) * 130}ms`);
    });
    const p = shown();
    pop.dataset.mode = page ? 'read' : 'pop'; pop.dataset.s = s;
    pop.style.setProperty('--shift', p.length === 1 ? (page % 2 ? -.5 : .5) : 0);
    out.textContent = !page ? `${name()} guide` : p.length === 2 ? `Pages ${p[0]} and ${p[1]} of 6` : page === 1 ? 'Cover' : `Page ${page} of 6`;
    toc.forEach(b => b.setAttribute('aria-current', String(p.includes(+b.dataset.page))));
    prev.disabled = !page; next.disabled = page === 6;
  };
  /* Pages are fetched and decoded before the leaf moves, so none turns over blank. */
  const ready = ns => Promise.race([
    Promise.all(imgs.filter(i => ns.includes(+i.dataset.n)).map(i => { i.loading = 'eager'; return i.decode().catch(() => {}); })),
    new Promise(ok => setTimeout(ok, 1500))]);
  let ask = 0;
  const turn = async n => {
    const id = ++ask, to = Math.max(0, Math.min(6, n)), k = Math.floor(to / 2);
    if (to) await ready([2 * k, 2 * k + 1]);
    if (id === ask) { page = to; render(); }
  };
  const step = d => {
    const p = shown();
    if (!p.length) return d > 0 && turn(1);
    turn(d > 0 ? p[p.length - 1] + 1 : one.matches || p[0] < 3 ? p[0] - 1 : p[0] - 2);
  };
  const choose = async way => {
    if (way === g) return turn(0);
    const id = ++run; g = way;
    tabs.forEach(t => t.setAttribute('aria-pressed', String(t.dataset.guide === way)));
    pop.classList.add('is-folded'); turn(0);
    const url = n => `${ART}guides/${way}-${n}.webp`;
    await Promise.all([load(`${ART}cut-${way}.webp`), load(url(2)), load(url(3)), new Promise(ok => setTimeout(ok, still ? 0 : 420))]);
    if (id !== run) return;
    imgs.forEach(i => { i.src = url(i.dataset.n); });
    cut.src = `${ART}cut-${way}.webp`;
    pop.style.setProperty('--g', `var(--${way})`);
    await ready([2, 3]);
    if (id !== run) return;
    pop.classList.remove('is-folded');
    ready([1, 4, 5, 6]);
  };
  const see = () => { const r = pop.getBoundingClientRect(); if (r.top < 0 || r.top > innerHeight * .5) pop.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' }); };
  tabs.forEach(t => t.addEventListener('click', () => { choose(t.dataset.guide); see(); }));
  toc.forEach(b => b.addEventListener('click', () => { turn(+b.dataset.page); see(); }));
  prev.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  back.addEventListener('click', () => { turn(0); next.focus({ preventScroll: true }); });
  book.addEventListener('click', e => {
    if (!page) return turn(1);
    const b = pop.getBoundingClientRect(); step(e.clientX > b.left + b.width / 2 ? 1 : -1);
  });
  let x0 = null, y0 = 0;
  const stage = pop.querySelector('.pop__stage');
  stage.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  stage.addEventListener('touchend', e => {
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
  }, { passive: true });
  one.addEventListener('change', render);
  render();
  inView(pop, () => ready([1, 2, 3, 4, 5, 6]), { rootMargin: '400px' });
  if (!still) {
    pop.classList.add('is-folded');
    inView(pop, () => pop.classList.remove('is-folded'), { threshold: .4 });
    if (matchMedia('(hover: hover)').matches) pop.addEventListener('pointermove', e => {
      const b = pop.getBoundingClientRect(), x = (e.clientX - b.left) / b.width - .5;
      pop.style.setProperty('--sway', `${x * 7}deg`); pop.style.setProperty('--tz', `${x * -5}deg`);
    });
  }
}
