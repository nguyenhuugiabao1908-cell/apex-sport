'use strict';
/* shop.js
   Màn hình Cửa hàng: lọc, sắp xếp, lưới sản phẩm. */

/* =====================================================================
   10. CỬA HÀNG: LỌC / SẮP XẾP
   ===================================================================== */
function defaultFilters() { return { cat: 'all', sub: 'all', price: 'all', brands: [], sort: 'default', q: '', limit: PAGE_SIZE }; }

function filteredProducts() {
  const f = state.filters;
  let list = state.products.slice();
  if (f.q) {
    const words = norm(f.q).split(/\s+/).filter(Boolean);
    list = list.filter(p => { const hay = norm(p.name + ' ' + p.brand + ' ' + p.description + ' ' + (CATEGORIES[p.category]?.name || p.category)); return words.every(w => hay.includes(w)); });
  }
  if (f.cat !== 'all') list = list.filter(p => p.category === f.cat);
  if (f.sub !== 'all') list = list.filter(p => p.sub === f.sub);
  if (f.price !== 'all') { const r = PRICE_RANGES.find(x => x.id === f.price); if (r) list = list.filter(p => p.price >= r.min && p.price < r.max); }
  if (f.brands.length) list = list.filter(p => f.brands.includes(p.brand));
  switch (f.sort) {
    case 'price-asc': list.sort((a, b) => a.price - b.price); break;
    case 'price-desc': list.sort((a, b) => b.price - a.price); break;
    case 'best': list.sort((a, b) => (b.sold || 0) - (a.sold || 0)); break;
    case 'rating': list.sort((a, b) => (b.rating || 0) - (a.rating || 0)); break;
  }
  return list;
}

function renderShop(animateFrom = 0) {
  const f = state.filters;
  const focusId = document.activeElement && document.activeElement.id;

  /* Danh mục chính + nhóm con */
  const catCount = id => state.products.filter(p => id === 'all' || p.category === id).length;
  $('#shopCats').innerHTML = [['all', { name: 'Tất cả', icon: 'fa-border-all' }], ...Object.entries(CATEGORIES)].map(([id, c]) =>
    `<button type="button" class="pill ${f.cat === id ? 'on' : ''}" data-act="f-cat" data-cat="${id}"><i class="fa-solid ${c.icon} mr-1.5"></i>${esc(c.name)} <span class="opacity-70">(${catCount(id)})</span></button>`).join('');
  const subs = (f.cat !== 'all' && CATEGORIES[f.cat]) ? CATEGORIES[f.cat].subs : {};
  const hasSubs = Object.keys(subs).length > 0;
  $('#shopSubs').classList.toggle('hidden', !hasSubs);
  $('#shopSubs').innerHTML = hasSubs ? [['all', 'Tất cả'], ...Object.entries(subs)].map(([id, name]) =>
    `<button type="button" class="pill !py-1.5 !text-[13px] ${f.sub === id ? 'on' : ''}" data-act="f-sub" data-sub="${id}">${esc(name)}</button>`).join('') : '';

  /* Mức giá & thương hiệu */
  $('#priceFilter').innerHTML = PRICE_RANGES.map(r =>
    `<label class="flex items-center gap-2.5 cursor-pointer text-sm text-slate-700 hover:text-orange-600"><input id="fp-${r.id}" type="radio" name="priceRange" value="${r.id}" data-change="f-price" class="accent-orange-500 w-4 h-4" ${f.price === r.id ? 'checked' : ''}>${esc(r.label)}</label>`).join('');
  const brands = [...new Set(state.products.map(p => p.brand))].sort((a, b) => a.localeCompare(b, 'vi'));
  $('#brandFilter').innerHTML = brands.map((b, i) => {
    const n = state.products.filter(p => p.brand === b).length;
    return `<label class="flex items-center gap-2.5 cursor-pointer text-sm text-slate-700 hover:text-orange-600"><input id="fb-${i}" type="checkbox" value="${esc(b)}" data-change="f-brand" class="accent-orange-500 w-4 h-4 rounded" ${f.brands.includes(b) ? 'checked' : ''}>${esc(b)} <span class="text-slate-400 text-xs">(${n})</span></label>`;
  }).join('');
  $('#sortSel').value = f.sort;

  /* Kết quả */
  const list = filteredProducts();
  const shown = list.slice(0, f.limit);
  $('#shopCount').innerHTML = `Hiển thị <b>${shown.length}</b> / <b>${list.length}</b> sản phẩm`;
  $('#searchChip').innerHTML = f.q ? `<span class="inline-flex items-center gap-2 pl-3 pr-1.5 py-1 rounded-full bg-orange-100 text-orange-700 text-sm font-semibold">Từ khóa: “${esc(f.q)}”<button type="button" class="w-6 h-6 grid place-items-center rounded-full hover:bg-orange-200" data-act="clear-q" aria-label="Xóa từ khóa"><i class="fa-solid fa-xmark text-xs"></i></button></span>` : '';
  if (!list.length) {
    $('#shopGrid').innerHTML = `<div class="col-span-full text-center bg-white rounded-3xl shadow-card py-16 px-6">
      <div class="w-20 h-20 mx-auto grid place-items-center rounded-full bg-slate-100 text-slate-400 text-3xl"><i class="fa-solid fa-magnifying-glass"></i></div>
      <h3 class="mt-4 text-xl font-extrabold">Không tìm thấy sản phẩm phù hợp</h3>
      <p class="text-slate-500 mt-1">Hãy thử thay đổi bộ lọc hoặc từ khóa tìm kiếm.</p>
      <button type="button" class="btn-primary mt-5" data-act="clear-filters"><i class="fa-solid fa-rotate-left"></i> Xóa bộ lọc</button></div>`;
  } else {
    $('#shopGrid').innerHTML = shown.map((p, i) => productCard(p, i - animateFrom, i >= animateFrom)).join('');
  }
  $('#loadMoreWrap').innerHTML = list.length > shown.length
    ? `<button type="button" class="btn-outline !px-8 !py-3" data-act="load-more">Xem thêm ${Math.min(PAGE_SIZE, list.length - shown.length)} sản phẩm <i class="fa-solid fa-chevron-down"></i></button>` : '';
  if (focusId) { const el = document.getElementById(focusId); if (el && el !== document.activeElement) el.focus(); }
}
