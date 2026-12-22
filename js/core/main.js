'use strict';
/* main.js
   Điểm khởi chạy - tải sau cùng. */

/* =====================================================================
   15. KHỞI TẠO
   ===================================================================== */
async function init() {
  if (location.protocol === 'file:' || location.port === '5500') {
    location.replace('http://127.0.0.1:3000/' + location.hash); return;
  }
  await initData();
  bindEvents();
  bindCopyCommandEvents();
  startQrGlobalLoops();
  bindImageDrop();
  renderUserArea();
  updateCartBadge();
  showView(routeFromHash());
  startCarouselLoop();
  setupObservers();
}
init().catch(error => {
  document.getElementById('main').innerHTML = `<div class="max-w-xl mx-auto p-8 my-10 rounded-2xl bg-white shadow-card"><h1 class="text-xl font-bold">Không kết nối được máy chủ</h1><p class="mt-3 text-slate-600">${esc(error.message)}</p><a href="http://127.0.0.1:3000/" class="btn-primary mt-5">Mở lại website</a></div>`;
});
