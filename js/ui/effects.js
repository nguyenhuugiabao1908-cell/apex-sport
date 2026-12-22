'use strict';
/* effects.js
   Hiệu ứng xuất hiện khi cuộn, đếm số. */

/* ---- Hiệu ứng xuất hiện khi cuộn + đếm số ---- */
function animateCount(el) {
  const target = Number(el.dataset.count) || 0;
  if (reduceMotion) { el.textContent = numFmt(target); return; }
  const t0 = performance.now(), dur = 1400;
  const step = now => {
    const k = Math.min(1, (now - t0) / dur), eased = 1 - Math.pow(1 - k, 3);
    el.textContent = numFmt(Math.round(target * eased));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function setupObservers() {
  const reveals = $$('.reveal'), counts = $$('[data-count]');
  if (!('IntersectionObserver' in window)) { reveals.forEach(e => e.classList.add('in')); counts.forEach(e => { e.textContent = numFmt(Number(e.dataset.count)); }); return; }
  const io = new IntersectionObserver(entries => entries.forEach(en => {
    if (!en.isIntersecting) return;
    if (en.target.hasAttribute('data-count')) animateCount(en.target); else en.target.classList.add('in');
    io.unobserve(en.target);
  }), { threshold: 0.15 });
  reveals.forEach(e => io.observe(e));
  counts.forEach(e => io.observe(e));
}
