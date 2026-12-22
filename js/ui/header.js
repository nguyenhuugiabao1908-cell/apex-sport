'use strict';
/* header.js
   Điều hướng SPA (hash), header, tìm kiếm gợi ý. */

/* =====================================================================
   6. ĐIỀU HƯỚNG (SPA) & HEADER
   ===================================================================== */
function updateCartBadge(bump = false) {
  const n = cartCount();
  const b = $('#cartBadge');
  b.textContent = n > 99 ? '99+' : String(n);
  if (bump && !reduceMotion) { b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); }
}

const routeFromHash = () => {
  const h = (location.hash || '').replace('#', '');
  if (h === 'checkout') return 'checkout';
  return ROUTES.includes(h) ? h : 'home';
};
function go(route) {
  if (location.hash === '#' + route) showView(route);
  else location.hash = '#' + route;
}
function goCheckoutBuyNow() {
  if (location.hash === '#checkout') showView('checkout');
  else location.hash = '#checkout';
}
function closeMobileNav() {
  $('#mobileNav').classList.add('hidden');
  $('#menuBtn').setAttribute('aria-expanded', 'false');
}
function showView(name) {
  if (name === 'checkout') {
    restoreBuyNowSession();
    if (!can('cart.use')) {
      clearBuyNow();
      name = can('dashboard.access') ? 'admin' : 'home';
      history.replaceState(null, '', '#' + name);
    } else if (!state.buyNow || !getProduct(state.buyNow.pid)) {
      clearBuyNow();
      name = 'cart';
      history.replaceState(null, '', '#cart');
    }
  } else {
    if (state.buyNow) clearBuyNow();
    if (name === 'cart' && !can('cart.use')) {
      name = can('dashboard.access') ? 'admin' : 'home';
      history.replaceState(null, '', '#' + name);
    }
  }
  const domView = name === 'checkout' ? 'cart' : name;
  state.view = domView;
  ROUTES.forEach(v => $('#view-' + v).classList.toggle('hidden', v !== domView));
  $$('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === name));
  $('#siteFooter').classList.toggle('hidden', domView !== 'home');   // chân trang giới thiệu chỉ hiện ở Trang chủ
  closeMobileNav();
  window.scrollTo({ top: 0, behavior: 'auto' });
  renderCurrent();
}
function renderCurrent() {
  switch (state.view) {
    case 'home': renderHome(); break;
    case 'shop': renderShop(); break;
    case 'cart': renderCart(); break;
    case 'account': renderAccount(); break;
    case 'admin': renderAdmin(); break;
  }
}

/* ---- Tìm kiếm thông minh (gợi ý khi gõ) ---- */
function searchProducts(q) {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return state.products.filter(p => {
    const hay = norm(p.name + ' ' + p.brand + ' ' + (CATEGORIES[p.category]?.name || p.category));
    return words.every(w => hay.includes(w));
  });
}
function renderSuggest(input, box) {
  const q = input.value.trim();
  if (!q) { box.classList.add('hidden'); box.innerHTML = ''; return; }
  const res = searchProducts(q);
  let html;
  if (!res.length) {
    html = `<div class="px-4 py-5 text-sm text-slate-500 text-center">Không tìm thấy sản phẩm nào cho “${esc(q)}”</div>`;
  } else {
    html = res.slice(0, 5).map(p => {
      const disc = discountPct(p);
      return `
      <button type="button" role="option" data-act="suggest-open" data-id="${esc(p.id)}">
        ${imgTag(imgSrc(p), p.name, 'w-12 h-12 rounded-lg object-cover bg-slate-100 shrink-0')}
        <span class="min-w-0 flex-1"><span class="block text-sm font-semibold line-clamp-1">${esc(p.name)}</span><span class="block text-xs text-slate-500">${esc(p.brand)}</span></span>
        <span class="text-right shrink-0">
          <span class="block text-sm font-bold text-orange-600 tabular-nums">${disc ? `<span class="text-[10px] font-extrabold text-orange-500 mr-1">KM</span>` : ''}${vnd(p.price)}</span>
          ${disc ? `<del class="block text-[11px] text-slate-400 tabular-nums">${vnd(p.oldPrice)}</del>` : ''}
        </span>
      </button>`;
    }).join('');
    html += `<button type="button" data-act="suggest-all" class="justify-center text-sm font-semibold text-orange-600 border-t border-slate-100">Xem tất cả ${res.length} kết quả <i class="fa-solid fa-arrow-right ml-1"></i></button>`;
  }
  box.innerHTML = html;
  box.classList.remove('hidden');
}
function hideSuggest() { $$('.suggest').forEach(b => b.classList.add('hidden')); }
function submitSearch(q) {
  state.filters = { ...defaultFilters(), q: q.trim() };
  hideSuggest();
  go('shop');
}
function bindSearch(input, box, mirror) {
  const run = debounce(() => renderSuggest(input, box), 250);
  input.addEventListener('input', () => { mirror.value = input.value; run(); });
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); submitSearch(input.value); }
    else if (e.key === 'ArrowDown') { const f = $('button', box); if (f) { e.preventDefault(); f.focus(); } }
  });
  input.addEventListener('focus', () => { if (input.value.trim()) renderSuggest(input, box); });
}
