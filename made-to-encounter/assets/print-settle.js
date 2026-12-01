/* Print cards settle ~2deg into their resting tilt the first time they scroll
   into view (400 ms ease-out, once). Nothing happens with reduced motion or
   without JS: cards simply rest at their tilt. rotate never affects layout (no CLS). */
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const io = still || !('IntersectionObserver' in window) ? null : new IntersectionObserver(entries => {
  entries.forEach(e => {
    if (!e.isIntersecting) return;
    e.target.classList.add('is-settled');
    io.unobserve(e.target);
  });
}, { threshold: 0.25 });

export function settle(root = document) {
  if (!io) return;
  root.querySelectorAll('.print:not(.print--settle)').forEach(el => {
    el.classList.add('print--settle');
    io.observe(el);
  });
}
