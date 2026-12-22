'use strict';
/* carousel.js
   Vòng xoay sản phẩm 3D ở trang chủ. */

/* =====================================================================
   8. VÒNG XOAY SẢN PHẨM 3D
   ===================================================================== */
const AUTO_MS = 3500;
let swipedAt = 0;

function carouselPickItems() {
  let list = state.products.filter(p => p.featured).slice(0, 6);
  if (list.length < 6) {
    const extra = [...state.products].filter(p => !list.includes(p)).sort((a, b) => (b.sold || 0) - (a.sold || 0));
    list = list.concat(extra.slice(0, 6 - list.length));
  }
  return list;
}

function carouselCardHTML(p, i) {
  const C = state.carousel;
  const sel = i === C.selected, disc = discountPct(p);
  const available = p.variants?.find(v => v.stock > 0);
  const opt = C.opt[p.id] ?? available?.option ?? p.options[0] ?? '';
  const col = C.color[p.id] ?? available?.color ?? p.colors[0] ?? '';
  C.opt[p.id] = opt; C.color[p.id] = col;
  const out = variantStock(p, opt, col) - qtyInCart(p.id, opt, col) <= 0;
  const colorChips = p.colors.map(c => `<button type="button" class="chip ${c === col ? 'chip-on' : ''}" data-act="c-color" data-pid="${esc(p.id)}" data-val="${esc(c)}">${esc(c)}</button>`).join('');
  const chips = p.options.map(o => `<button type="button" class="chip ${o === opt ? 'chip-on' : ''}" data-act="c-opt" data-pid="${esc(p.id)}" data-val="${esc(o)}">${esc(o)}</button>`).join('');
  const cat = CATEGORIES[p.category] || { name: p.category, icon: 'fa-medal' };
  return `
  <div class="c-item" data-idx="${i}">
    <article class="c-card ${sel ? 'is-selected' : ''}" data-act="c-select" data-idx="${i}" tabindex="0" role="group" aria-label="${esc(p.name)} - ${vnd(p.price)}">
      <div class="c-img">
        ${imgTag(imgSrcFor(p, col), p.name)}
        <span class="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-bold bg-black/55 backdrop-blur"><i class="fa-solid ${cat.icon} mr-1 text-orange-400"></i>${esc(cat.name)}</span>
        ${disc ? `<span class="absolute top-2 right-2 px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-grad">Giảm ${disc}%</span>` : ''}
      </div>
      <div class="px-4 pt-3 pb-3 shrink-0">
        <p class="text-[11px] uppercase tracking-wider text-orange-300 font-semibold">${esc(p.brand)}</p>
        <h3 class="text-sm font-bold leading-snug line-clamp-2 mt-0.5">${esc(p.name)}</h3>
        ${disc
          ? `<div class="mt-1.5">
               <div class="flex items-center gap-1.5 flex-wrap">
                 <span class="px-1.5 py-0.5 rounded bg-orange-500/25 border border-orange-400/40 text-[10px] font-extrabold text-orange-300">Giá KM</span>
                 <span class="text-lg font-black text-orange-400 tabular-nums">${vnd(p.price)}</span>
               </div>
               <div class="text-[11px] text-slate-300/80 mt-0.5">Giá gốc: <del class="text-slate-400">${vnd(p.oldPrice)}</del></div>
             </div>`
          : `<div class="mt-1.5 flex items-baseline gap-1.5"><span class="text-[10px] font-semibold text-slate-400">Giá bán:</span><span class="text-lg font-black text-orange-400 tabular-nums">${vnd(p.price)}</span></div>`}
      </div>
      <div class="c-extra px-4 pb-4">
        ${p.options.length ? `<p class="text-[11px] text-slate-300 mb-1.5">${esc(p.optLabel || 'Phân loại')}:</p><div class="flex flex-wrap gap-1.5 mb-3">${chips}</div>` : ''}
        ${p.colors.length > 1 ? `<p class="text-[11px] text-slate-300 mb-1.5">Màu sắc:</p><div class="flex flex-wrap gap-1.5 mb-3">${colorChips}</div>` : ''}
        <div class="grid ${can('cart.use') ? 'grid-cols-5' : 'grid-cols-1'} gap-2">
          ${can('cart.use') ? `<button type="button" class="btn-primary col-span-3 !px-2 !py-2 text-xs ${out ? 'is-disabled' : ''}" data-act="c-add" data-pid="${esc(p.id)}" ${out ? 'disabled' : ''}><i class="fa-solid fa-cart-plus"></i>${out ? 'Hết hàng' : 'Thêm vào giỏ ngay'}</button>` : ''}
          <button type="button" class="btn-ghost ${can('cart.use') ? 'col-span-2' : ''} !px-2 !py-2 text-xs" data-act="c-detail" data-pid="${esc(p.id)}">Xem chi tiết</button>
        </div>
      </div>
    </article>
  </div>`;
}

function updateCarouselPurchase(pid) {
  const p = getProduct(pid), C = state.carousel;
  const button = $$('#cStage [data-act="c-add"]').find(b => b.dataset.pid === pid);
  if (!p || !button) return;
  const remain = variantStock(p, C.opt[pid] || '', C.color[pid] || '') - qtyInCart(pid, C.opt[pid] || '', C.color[pid] || '');
  button.disabled = remain <= 0;
  button.classList.toggle('is-disabled', remain <= 0);
  button.innerHTML = `<i class="fa-solid fa-cart-plus"></i>${remain <= 0 ? 'Hết lượt thêm' : 'Thêm vào giỏ ngay'}`;
}

function buildCarousel() {
  const C = state.carousel, stage = $('#cStage');
  const prevId = C.selected >= 0 && C.items[C.selected] ? C.items[C.selected].id : null;
  C.items = carouselPickItems();
  C.selected = prevId ? C.items.findIndex(p => p.id === prevId) : -1;
  stage.innerHTML = C.items.map(carouselCardHTML).join('');
  stage.classList.toggle('has-sel', C.selected >= 0);
  C.els = $$('.c-item', stage);
  $('#cDots').innerHTML = C.items.map((p, i) => `<button type="button" class="c-dot" data-act="c-dot" data-idx="${i}" aria-label="Xem ${esc(p.name)}"></button>`).join('');
  carouselLayout();
  if (document.fonts) document.fonts.ready.then(carouselLayout);
}

/* Đặt vị trí từng thẻ trên elip 3D: translate3d + scale (hướng mặt luôn về phía người xem) */
function carouselLayout() {
  const C = state.carousel, n = C.els.length, stage = $('#cStage');
  if (!n || !stage) return;
  const w = stage.clientWidth || 800, mobile = w < 640, step = (Math.PI * 2) / n;
  const Rx = mobile ? Math.min(w * 0.42, 190) : Math.min(w * 0.33, 420);
  const Rz = mobile ? 90 : 230;
  fitCarouselContent(stage, Rz);
  C.els.forEach((el, i) => {
    const a = (i - C.rot) * step;
    const d = (Math.cos(a) + 1) / 2;                     // 1 = ở phía trước, 0 = ở phía sau
    let r = (((i - C.rot) % n) + n) % n; if (r > n / 2) r -= n;
    const ar = Math.abs(r);
    let op = 1;                                           // desktop: giữ đặc, làm tối theo độ sâu (không lộ thẻ phía sau)
    if (mobile) op = ar <= 1 ? 1 - 0.58 * ar : Math.max(0, 0.42 - (ar - 1) * 0.84);
    el.style.setProperty("--shade", (mobile ? 0 : (1 - d) * 0.62).toFixed(3));
    const s = 0.6 + 0.4 * d;
    el.style.transform = `translate3d(${(Math.sin(a) * Rx).toFixed(1)}px,0,${(Math.cos(a) * Rz).toFixed(1)}px) scale(${s.toFixed(3)})`;
    el.style.opacity = op.toFixed(3);
    el.style.zIndex = String(Math.round(d * 100));
    el.style.pointerEvents = op < 0.05 ? 'none' : 'auto';
  });
  updateDots();
}

/* Đo nội dung thật để tên, size và màu xuống dòng không làm cắt nút bên dưới. */
function fitCarouselContent(stage, depth) {
  const wrap = stage.parentElement, C = state.carousel;
  C.els.forEach((el, i) => {
    if (i !== C.selected) {
      el.style.removeProperty('--c-card-height');
      el.style.removeProperty('--c-extra-height');
    }
  });
  const item = C.els[C.selected];
  if (!item) {
    wrap.style.removeProperty('--c-expanded-stage-height');
    return;
  }
  const card = $('.c-card', item), image = $('.c-img', card), extra = $('.c-extra', card);
  const extraHeight = extra.scrollHeight;
  const styles = getComputedStyle(stage);
  const baseHeight = parseFloat(styles.getPropertyValue('--c-card-height'));
  const minImageHeight = parseFloat(getComputedStyle(image).minHeight);
  const height = Math.max(baseHeight, Math.ceil(minImageHeight + image.nextElementSibling.offsetHeight + extraHeight + card.offsetHeight - card.clientHeight));
  item.style.setProperty('--c-extra-height', `${extraHeight}px`);
  item.style.setProperty('--c-card-height', `${height}px`);
  // Chừa chỗ cho cả hiệu ứng phóng to và phối cảnh 3D, giữ chấm điều hướng bên dưới.
  const perspective = parseFloat(styles.perspective);
  const scale = parseFloat(styles.getPropertyValue('--c-selected-scale'));
  wrap.style.setProperty('--c-expanded-stage-height', `${Math.ceil(height * scale * perspective / (perspective - depth)) + 24}px`);
}
function updateDots() {
  const C = state.carousel, n = C.items.length;
  if (!n) return;
  const act = ((Math.round(C.rot) % n) + n) % n;
  $$('#cDots .c-dot').forEach((d, i) => d.classList.toggle('on', i === act));
}
function applySelection() {
  const C = state.carousel;
  $('#cStage').classList.toggle('has-sel', C.selected >= 0);
  $$('#cStage .c-card').forEach((el, i) => el.classList.toggle('is-selected', i === C.selected));
  carouselLayout();
}
function carouselSelect(i) {
  const C = state.carousel, n = C.items.length;
  if (!n) return;
  C.selected = i;
  let diff = (((i - C.target) % n) + n) % n; if (diff > n / 2) diff -= n;
  C.target += diff;
  applySelection();
}
function carouselDeselect() { state.carousel.selected = -1; applySelection(); }
function carouselStep(dir) {
  const C = state.carousel;
  if (!C.items.length) return;
  C.selected = -1; applySelection();
  C.target += dir;
}
function carouselGoTo(i) {
  const C = state.carousel, n = C.items.length;
  if (!n) return;
  C.selected = -1; applySelection();
  let diff = (((i - C.target) % n) + n) % n; if (diff > n / 2) diff -= n;
  C.target += diff;
}
function startCarouselLoop() {
  const C = state.carousel;
  const frame = () => {
    const diff = C.target - C.rot;
    if (Math.abs(diff) > 0.0004) {
      C.rot = reduceMotion ? C.target : C.rot + diff * 0.11;
      carouselLayout();
    } else if (C.rot !== C.target) { C.rot = C.target; carouselLayout(); }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  setInterval(() => {
    if (reduceMotion || document.hidden || state.view !== 'home' || modalStack.length) return;
    if (C.hover || C.selected >= 0 || !C.items.length) return;
    C.target += 1;
  }, AUTO_MS);
}
