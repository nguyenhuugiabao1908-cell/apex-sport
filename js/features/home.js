'use strict';
/* home.js
   Màn hình Trang chủ. */

/* =====================================================================
   9. TRANG CHỦ
   ===================================================================== */
function renderHome() {
  $('#homeCats').innerHTML = Object.entries(CATEGORIES).map(([id, c], i) => {
    const count = state.products.filter(p => p.category === id).length;
    return `<button type="button" data-act="goto-cat" data-cat="${id}" class="group relative overflow-hidden text-left rounded-2xl p-5 sm:p-6 bg-white shadow-card border border-slate-100 hover:-translate-y-1.5 hover:shadow-xl hover:border-orange-300 transition duration-300">
      <span class="w-14 h-14 grid place-items-center rounded-2xl bg-grad text-white text-2xl shadow-lg shadow-orange-500/30 group-hover:scale-110 transition"><i class="fa-solid ${c.icon}"></i></span>
      <span class="block mt-4 font-extrabold text-lg text-slate-900">${esc(c.name)}</span>
      <span class="block text-sm text-slate-500 mt-0.5">${esc(c.desc)}</span>
      <span class="block mt-3 text-xs font-bold text-orange-600">${count} sản phẩm <i class="fa-solid fa-arrow-right ml-1 group-hover:translate-x-1 transition"></i></span>
    </button>`;
  }).join('');
  const top = [...state.products].sort((a, b) => (b.sold || 0) - (a.sold || 0)).slice(0, 8);
  $('#homeGrid').innerHTML = top.map((p, i) => productCard(p, i)).join('');
  renderHomeCoupons();
  buildCarousel();
}
