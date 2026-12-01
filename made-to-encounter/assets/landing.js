/* Landing interactions: collection tint + expand, scroll-driven steps, guide flip-book. */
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

/* ---- How it works: active step drives the sticky numeral ---- */
const steps = document.querySelectorAll('.how__step');
const num = document.getElementById('how-num');
if (steps.length && num) {
  const io = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      steps.forEach(s => s.dataset.active = String(s === e.target));
      num.textContent = e.target.dataset.step;
    });
  }, { rootMargin: '-45% 0px -45% 0px' });
  steps.forEach(s => io.observe(s));
}

/* ---- Guide flip-book: s = number of turned leaves (0..4) ---- */
const book = document.getElementById('book');
if (book) {
  const leaves = [...book.querySelectorAll('.leaf')];
  const prev = document.getElementById('book-prev');
  const next = document.getElementById('book-next');
  const out = document.getElementById('book-out');
  const toc = [...document.querySelectorAll('.toc button')];
  const N = leaves.length;
  let s = 0;
  const render = () => {
    leaves.forEach((leaf, i) => {
      const flipped = i < s;
      leaf.dataset.flipped = String(flipped);
      leaf.style.zIndex = flipped ? i + 1 : N - i;
    });
    book.dataset.state = s === 0 ? 'start' : s === N ? 'end' : 'open';
    const pages = s === 0 ? [1] : s === N ? [2 * N] : [2 * s, 2 * s + 1];
    out.textContent = s === 0 ? 'Cover' : s === N ? `Page ${2 * N}` : `Pages ${pages[0]}–${pages[1]}`;
    toc.forEach(b => b.setAttribute('aria-current', String(pages.includes(+b.dataset.page))));
    prev.disabled = s === 0;
    next.disabled = s === N;
  };
  prev.addEventListener('click', () => { s = Math.max(0, s - 1); render(); });
  next.addEventListener('click', () => { s = Math.min(N, s + 1); render(); });
  toc.forEach(b => b.addEventListener('click', () => { s = Math.floor(+b.dataset.page / 2); render(); }));
  render();
}
