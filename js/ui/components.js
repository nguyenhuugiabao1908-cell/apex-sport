'use strict';
/* components.js
   Thành phần dùng chung: thẻ sản phẩm, modal chi tiết sản phẩm. */

/* =====================================================================
   7. THẺ SẢN PHẨM & CÁC KHỐI DÙNG CHUNG
   ===================================================================== */
function productCard(p, i = 0, animate = true) {
  const disc = discountPct(p), out = p.stock <= 0, saved = disc ? Math.max(0, p.oldPrice - p.price) : 0;
  const priceBlock = disc ? `
    <div class="price-box is-promo">
      <div class="flex items-center gap-1.5 flex-wrap">
        <span class="price-tag-sale"><i class="fa-solid fa-bolt text-[9px]" aria-hidden="true"></i>Giá KM</span>
        <span class="price-now text-lg font-black text-orange-600 leading-none tabular-nums">${vnd(p.price)}</span>
      </div>
      <div class="flex items-center justify-between gap-1.5 flex-wrap text-[11px]">
        <span class="text-slate-500">Giá gốc: <del class="text-slate-400 font-semibold tabular-nums">${vnd(p.oldPrice)}</del></span>
        <span class="price-save-pill">-${compactVnd(saved)}</span>
      </div>
    </div>` : `
    <div class="price-box is-regular">
      <div class="flex items-center gap-1.5 flex-wrap">
        <span class="price-tag-regular">Giá bán</span>
        <span class="price-now text-lg font-black text-slate-900 leading-none tabular-nums">${vnd(p.price)}</span>
      </div>
      <div class="text-[11px] text-slate-400">Giá niêm yết chính hãng</div>
    </div>`;
  return `
  <article class="pcard group ${animate ? 'fade-up' : ''}" style="animation-delay:${Math.min(i, 11) * 40}ms" data-act="open-product" data-id="${esc(p.id)}" tabindex="0" role="group" aria-label="${esc(p.name)}">
    <div class="relative aspect-square overflow-hidden bg-slate-100">
      ${imgTag(imgSrc(p), p.name, 'w-full h-full object-cover transition duration-500 group-hover:scale-110 ' + (out ? 'grayscale opacity-70' : ''))}
      ${disc ? `<span class="absolute top-3 left-3 px-2.5 py-1 rounded-full text-xs font-extrabold text-white bg-grad shadow"><i class="fa-solid fa-bolt text-[10px] mr-0.5" aria-hidden="true"></i>Giảm ${disc}%</span>` : ''}
      ${out ? `<span class="absolute inset-0 grid place-items-center"><span class="px-4 py-1.5 rounded-full bg-slate-900/85 text-white text-sm font-bold">Hết hàng</span></span>`
            : (p.stock <= 5 ? `<span class="absolute top-3 right-3 px-2 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-700">Sắp hết</span>` : '')}
      ${!out && can('cart.use') ? `<button type="button" class="quick" data-act="quick-add" data-id="${esc(p.id)}" aria-label="Thêm ${esc(p.name)} vào giỏ hàng"><i class="fa-solid fa-cart-plus"></i></button>` : ''}
    </div>
    <div class="p-3.5 sm:p-4">
      <p class="text-[11px] uppercase tracking-wider font-semibold text-orange-600">${esc(p.brand)}</p>
      <h3 class="mt-1 font-bold text-slate-900 leading-snug line-clamp-2 min-h-[2.6rem] text-[15px]">${esc(p.name)}</h3>
      <div class="mt-2 flex items-center gap-2">${stars(p.rating || 0)}<span class="text-xs text-slate-500">${(p.rating || 0).toFixed(1)}</span></div>
      ${priceBlock}
      <p class="mt-1.5 text-xs text-slate-500">Đã bán ${numFmt(p.sold || 0)}</p>
    </div>
  </article>`;
}


/* =====================================================================
   11. MODAL CHI TIẾT SẢN PHẨM
   ===================================================================== */
function openProductModal(pid) {
  const p = getProduct(pid);
  if (!p) return;
  const available = p.variants?.find(v => v.stock > 0);
  state.modal = { pid, option: available?.option ?? p.options[0] ?? '', color: available?.color ?? p.colors[0] ?? '', qty: 1 };
  renderProductModal();
  openModal('modal-product');
  loadReviews(pid);
}
function renderProductModal() {
  const m = state.modal, p = getProduct(m.pid);
  if (!p) { closeModal('modal-product'); return; }
  const shopping = can('cart.use');
  const selectedStock = variantStock(p, m.option, m.color);
  const disc = discountPct(p), inCart = shopping ? qtyInCart(p.id, m.option, m.color) : 0, remain = Math.max(0, selectedStock - inCart), out = selectedStock <= 0;
  m.qty = clamp(m.qty, 1, Math.max(1, selectedStock));
  const canAddCart = !out && remain >= 1 && m.qty <= remain;
  const stockHtml = out ? `<span class="text-red-600 font-bold"><i class="fa-solid fa-circle-xmark mr-1"></i>Phân loại này đã hết hàng</span>`
    : selectedStock <= 5 ? `<span class="text-amber-600 font-bold"><i class="fa-solid fa-triangle-exclamation mr-1"></i>Chỉ còn ${numFmt(selectedStock)} sản phẩm</span>`
    : `<span class="text-emerald-600 font-bold"><i class="fa-solid fa-circle-check mr-1"></i>Còn ${numFmt(selectedStock)} sản phẩm trong kho</span>`;
  const multiVariantNote = (p.variants && p.variants.length > 1)
    ? `<div class="text-xs text-slate-400 mt-0.5">Tồn kho của phân loại đang chọn · Tổng các mẫu: ${numFmt(p.stock)}</div>`
    : '';
  const optStockSum = o => m.color ? variantStock(p, o, m.color) : (p.variants || []).filter(v => v.option === o).reduce((s, v) => s + v.stock, 0);
  const colStockSum = c => m.option ? variantStock(p, m.option, c) : (p.variants || []).filter(v => v.color === c).reduce((s, v) => s + v.stock, 0);
  const optHtml = p.options.length ? `
    <div class="mt-5"><p class="lbl">${esc(p.optLabel || 'Phân loại')}: <span class="text-orange-600">${esc(m.option)}</span></p>
    <div class="flex flex-wrap gap-2">${p.options.map(o => {
      const zero = optStockSum(o) <= 0;
      return `<button type="button" class="chip ${o === m.option ? 'chip-on' : ''} ${zero && o !== m.option ? 'opacity-55 line-through border-dashed' : ''}" data-act="pm-opt" data-val="${esc(o)}" ${zero ? 'title="Phân loại này hiện hết hàng"' : ''}>${esc(o)}</button>`;
    }).join('')}</div></div>` : '';
  const colorHtml = p.colors.length ? `
    <div class="mt-4"><p class="lbl">Màu sắc: <span class="text-orange-600">${esc(m.color)}</span></p>
    <div class="flex flex-wrap gap-2">${p.colors.map(c => {
      const zero = colStockSum(c) <= 0;
      return `<button type="button" class="chip ${c === m.color ? 'chip-on' : ''} ${zero && c !== m.color ? 'opacity-55 line-through border-dashed' : ''}" data-act="pm-color" data-val="${esc(c)}" ${zero ? 'title="Màu này hiện hết hàng ở size đang chọn"' : ''}>${esc(c)}</button>`;
    }).join('')}</div></div>` : '';
  const swap = m.swap; m.swap = false;   // chỉ chạy hiệu ứng chuyển ảnh khi vừa đổi màu
  const hasColorImgs = p.colors.length > 1 && p.colors.some(c => p.colorImages && p.colorImages[c]);
  const thumbs = hasColorImgs ? `<div class="absolute left-3 right-3 bottom-3 flex gap-2 overflow-x-auto p-1">${p.colors.map(c => `<button type="button" data-act="pm-color" data-val="${esc(c)}" title="${esc(c)}" aria-label="Màu ${esc(c)}" class="w-14 h-14 shrink-0 rounded-xl overflow-hidden border-2 bg-white shadow ${c === m.color ? 'border-orange-500 ring-2 ring-orange-300' : 'border-white'}">${imgTag(imgSrcFor(p, c), c, 'w-full h-full object-cover')}</button>`).join('')}</div>` : '';
  $('#modal-product .modal-content').innerHTML = `
    <div class="grid md:grid-cols-2">
      <div class="relative bg-slate-100 md:rounded-l-[1.4rem] overflow-hidden min-h-[260px]">
        ${imgTag(imgSrcFor(p, m.color), p.name, 'w-full h-full object-cover aspect-square md:aspect-auto ' + (swap ? 'img-swap' : ''))}
        ${thumbs}
        ${disc ? `<span class="absolute top-4 left-4 px-3 py-1 rounded-full text-sm font-extrabold text-white bg-grad shadow-lg"><i class="fa-solid fa-bolt mr-1" aria-hidden="true"></i>Giảm ${disc}%</span>` : ''}
      </div>
      <div class="p-6 sm:p-8">
        <p class="text-xs uppercase tracking-wider font-bold text-orange-600">${esc(p.brand)} · ${esc(CATEGORIES[p.category]?.name || p.category)}</p>
        <h2 class="mt-1 text-2xl font-black leading-tight pr-8">${esc(p.name)}</h2>
        <div class="mt-2 flex items-center gap-3 text-sm">${stars(p.rating || 0)}<span class="font-semibold">${(p.rating || 0).toFixed(1)}</span>${p.reviewCount ? `<button type="button" class="text-orange-600 font-medium" data-act="rv-scroll">(${p.reviewCount} đánh giá)</button>` : ''}<span class="text-slate-400">·</span><span class="text-slate-500">Đã bán ${numFmt(p.sold || 0)}</span></div>
        ${disc ? `
        <div class="mt-4 rounded-2xl border border-orange-200/90 bg-gradient-to-r from-orange-50 via-rose-50/60 to-amber-50/40 p-3.5 sm:p-4">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-grad text-white text-xs font-extrabold shadow-sm">
              <i class="fa-solid fa-tag" aria-hidden="true"></i>GIÁ KHUYẾN MÃI · GIẢM ${disc}%
            </span>
            <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold">
              Tiết kiệm ${vnd(p.oldPrice - p.price)}
            </span>
          </div>
          <div class="mt-2 flex items-baseline gap-3 flex-wrap">
            <span class="text-3xl font-black text-orange-600 tabular-nums">${vnd(p.price)}</span>
            <span class="text-sm text-slate-500 font-medium">Giá gốc: <del class="text-base text-slate-400 font-semibold tabular-nums">${vnd(p.oldPrice)}</del></span>
          </div>
        </div>` : `
        <div class="mt-4 rounded-2xl border border-slate-200/80 bg-slate-50/80 p-3.5 sm:p-4">
          <span class="text-xs font-bold uppercase tracking-wider text-slate-500 block">Giá niêm yết</span>
          <span class="mt-1 block text-3xl font-black text-slate-900 tabular-nums">${vnd(p.price)}</span>
        </div>`}
        <p class="mt-3 text-sm text-slate-600 leading-relaxed">${esc(p.description || 'Sản phẩm chính hãng, bảo hành 1 đổi 1 trong 30 ngày.')}</p>
        ${optHtml}${colorHtml}
        <div class="mt-5 flex items-center gap-4 flex-wrap">
          ${shopping ? `<div class="qty" role="group" aria-label="Số lượng">
            <button type="button" data-act="pm-dec" aria-label="Giảm số lượng" ${out || m.qty <= 1 ? 'disabled' : ''}><i class="fa-solid fa-minus"></i></button>
            <input type="text" inputmode="numeric" pattern="[0-9]*" class="qty-inp" data-qty-kind="modal" data-max="${selectedStock}" value="${out ? 0 : m.qty}" ${out ? 'disabled' : ''} aria-label="Nhập số lượng cần mua">
            <button type="button" data-act="pm-inc" aria-label="Tăng số lượng" ${out || m.qty >= selectedStock ? 'disabled' : ''}><i class="fa-solid fa-plus"></i></button>
          </div>` : ''}
          <div class="text-sm">${stockHtml}${multiVariantNote}${inCart ? `<div class="text-xs text-orange-600 font-medium mt-0.5">Trong giỏ đã có ${inCart} sản phẩm${remain < 1 ? ' (đạt tối đa tồn kho)' : ` (có thể thêm tối đa ${remain})`}</div>` : ''}</div>
        </div>
        ${shopping ? `<div class="mt-6 grid grid-cols-2 gap-3">
          <button type="button" class="btn-outline !py-3" data-act="pm-add" ${!canAddCart ? 'disabled style="opacity:.5;cursor:not-allowed"' : ''}><i class="fa-solid fa-cart-plus"></i> Thêm vào giỏ</button>
          <button type="button" class="btn-primary !py-3 ${out ? 'is-disabled' : ''}" data-act="pm-buy" ${out ? 'disabled' : ''}><i class="fa-solid fa-bolt"></i> Mua ngay</button>
        </div>` : ''}
        <ul class="mt-5 text-xs text-slate-500 space-y-1">
          <li><i class="fa-solid fa-shield-halved text-orange-500 w-4"></i> Hàng chính hãng - bảo hành 1 đổi 1 trong 30 ngày</li>
          <li><i class="fa-solid fa-truck-fast text-orange-500 w-4"></i> Miễn phí vận chuyển cho đơn từ ${vnd(FREE_SHIP_FROM)}</li>
        </ul>
      </div>
    </div>
    <section class="px-6 sm:px-8 py-6 border-t border-slate-100" aria-label="Đánh giá sản phẩm">
      <h3 class="font-extrabold text-lg mb-3">Đánh giá sản phẩm</h3>
      <div id="pm-reviews" data-pid="${esc(p.id)}">${reviewSectionHTML(p.id)}</div>
    </section>`;
}
function rerenderProductModal() {
  const ae = document.activeElement;
  const act = ae && ae.dataset ? ae.dataset.act : null, val = ae && ae.dataset ? ae.dataset.val : null;
  renderProductModal();
  if (act) { const el = $(`#modal-product [data-act="${act}"]${val != null ? `[data-val="${CSS.escape(val)}"]` : ''}`); if (el && !el.disabled) el.focus(); }
}
