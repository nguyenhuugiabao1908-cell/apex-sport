'use strict';
/* checkout.js
   Màn hình Giỏ hàng & Thanh toán kiểu Shopee / Lazada (địa chỉ hành chính 2 cấp sau sáp nhập). */

/* =====================================================================
   12. GIỎ HÀNG & THANH TOÁN
   ===================================================================== */
function variantText(p, option, color) {
  const parts = [];
  if (option) parts.push(`${p.optLabel || 'Phân loại'}: ${option}`);
  if (color) parts.push(`Màu: ${color}`);
  return parts.join(' · ');
}

function renderCart() {
  if (!can('cart.use')) { showView('cart'); return; }
  const buyMode = isBuyNowMode();
  const lines = activeCheckoutLines();
  const savedCartQty = cartCount();
  const heroEl = $('#cartHeroInner');
  if (heroEl) {
    heroEl.innerHTML = buyMode
      ? `<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
           <div>
             <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-500/20 border border-orange-400/30 text-orange-300 text-xs font-bold mb-2">
               <i class="fa-solid fa-bolt"></i> Mua ngay · Không tự thêm vào giỏ hàng
             </div>
             <h1 class="text-3xl font-black">Thanh toán <span class="text-grad">Mua ngay</span></h1>
             <p class="text-slate-300 text-sm mt-1">Chỉ đặt riêng sản phẩm bạn vừa chọn${savedCartQty > 0 ? ` · Giỏ hàng hiện tại (${savedCartQty} sản phẩm) vẫn được giữ nguyên` : ''}.</p>
           </div>
           <div class="flex items-center gap-2 shrink-0">
             ${savedCartQty > 0 ? `<a href="#cart" class="btn-ghost !py-2 !px-4 text-xs sm:text-sm"><i class="fa-solid fa-cart-shopping"></i> Xem giỏ hàng (${savedCartQty})</a>` : ''}
             <button type="button" data-act="buynow-cancel" class="btn-ghost !py-2 !px-4 text-xs sm:text-sm"><i class="fa-solid fa-arrow-left"></i> Tiếp tục mua sắm</button>
           </div>
         </div>`
      : `<h1 class="text-3xl font-black">Giỏ hàng &amp; <span class="text-grad">Thanh toán</span></h1>`;
  }
  const headEl = $('#cartItemsHead');
  if (headEl) {
    headEl.innerHTML = buyMode
      ? `<h2 class="font-extrabold text-lg flex items-center gap-2"><i class="fa-solid fa-bolt text-orange-500"></i>Sản phẩm mua ngay</h2>
         <div class="flex items-center gap-3">
           <button type="button" data-act="buynow-edit" class="text-xs sm:text-sm font-semibold text-orange-600 hover:underline"><i class="fa-solid fa-sliders mr-1"></i>Đổi phân loại</button>
           <button type="button" data-act="buynow-cancel" class="text-xs sm:text-sm text-slate-500 hover:text-red-600"><i class="fa-solid fa-xmark mr-1"></i>Hủy mua ngay</button>
         </div>`
      : `<h2 class="font-extrabold text-lg">Sản phẩm đã chọn</h2>
         <button type="button" data-act="cart-clear" class="text-sm text-slate-500 hover:text-red-600"><i class="fa-regular fa-trash-can mr-1"></i>Xóa tất cả</button>`;
  }
  $('#cartEmpty').classList.toggle('hidden', lines.length > 0);
  $('#cartFilled').classList.toggle('hidden', lines.length === 0);
  if (!lines.length) return;
  $('#cartItems').innerHTML = lines.map(l => {
    const p = l.p, vStock = variantStock(p, l.option, l.color), canInc = l.qty < vStock;
    const decAct = buyMode ? 'buynow-dec' : 'cart-dec';
    const incAct = buyMode ? 'buynow-inc' : 'cart-inc';
    return `
    <div class="flex gap-3 sm:gap-4 p-4 sm:p-5 border-b border-slate-100 last:border-0 fade-up" data-cart-row="${esc(l.key)}">
      <button type="button" data-act="${buyMode ? 'buynow-edit' : 'open-product'}" data-id="${esc(p.id)}" class="shrink-0">${imgTag(imgSrcFor(p, l.color), p.name, 'w-20 h-20 sm:w-24 sm:h-24 rounded-xl object-cover bg-slate-100')}</button>
      <div class="flex-1 min-w-0">
        <div class="flex justify-between gap-3">
          <div class="min-w-0">
            <h3 class="font-bold leading-snug line-clamp-2">${esc(p.name)}</h3>
            <p class="text-sm text-slate-500 mt-0.5">${esc(variantText(p, l.option, l.color))}</p>
            ${discountPct(p)
              ? `<div class="mt-1 flex items-center gap-2 flex-wrap">
                   <span class="price-tag-sale !text-[10px]">Giá KM</span>
                   <span class="text-sm font-extrabold text-orange-600 tabular-nums">${vnd(p.price)}</span>
                   <span class="text-xs text-slate-400">Giá gốc: <del class="tabular-nums">${vnd(p.oldPrice)}</del></span>
                 </div>`
              : `<p class="text-sm font-semibold text-orange-600 mt-0.5 tabular-nums">${vnd(p.price)}</p>`}
          </div>
          ${buyMode ? '' : `<button type="button" class="w-9 h-9 shrink-0 grid place-items-center rounded-full text-slate-400 hover:bg-red-50 hover:text-red-600 transition" data-act="cart-remove" data-key="${esc(l.key)}" aria-label="Xóa ${esc(p.name)} khỏi giỏ"><i class="fa-regular fa-trash-can"></i></button>`}
        </div>
        <div class="mt-3 flex items-center justify-between flex-wrap gap-2">
          <div class="flex items-center gap-2.5 flex-wrap">
            <div class="qty" role="group" aria-label="Số lượng ${esc(p.name)}">
              <button type="button" data-act="${decAct}" data-key="${esc(l.key)}" aria-label="Giảm số lượng" ${l.qty <= 1 ? 'disabled' : ''}><i class="fa-solid fa-minus"></i></button>
              <input type="text" inputmode="numeric" pattern="[0-9]*" class="qty-inp" data-qty-kind="${buyMode ? 'buynow' : 'cart'}" data-key="${esc(l.key)}" data-max="${vStock}" value="${l.qty}" aria-label="Nhập số lượng ${esc(p.name)}" title="Nhập trực tiếp số lượng bằng bàn phím">
              <button type="button" data-act="${incAct}" data-key="${esc(l.key)}" aria-label="Tăng số lượng" ${canInc ? '' : 'disabled'}><i class="fa-solid fa-plus"></i></button>
            </div>
            <span class="text-xs text-slate-400">Còn <b class="text-slate-600">${numFmt(vStock)}</b> trong kho</span>
          </div>
          <div class="font-extrabold text-slate-900" data-line-total="${esc(l.key)}">${vnd(p.price * l.qty)}</div>
        </div>
      </div>
    </div>`;
  }).join('');
  renderSummary();
  updateQR();
  renderCheckoutAuth();
  renderCheckoutAddressSection();
  prefillCheckout();
}

/* Dựng phần Địa chỉ nhận hàng kiểu Shopee / Lazada */
function renderCheckoutAddressSection() {
  const box = $('#checkoutAddressBox');
  if (!box) return;
  const selected = getSelectedCheckoutAddress();

  if (selected) {
    const sug = selected.suggested;
    const canOneClickUpgrade = selected.isLegacy && sug && sug.provinceCode && sug.wardCode && sug.fullAddress;
    box.innerHTML = `
      <div class="flex items-center justify-between flex-wrap gap-2 mb-3">
        <h2 class="font-extrabold text-lg text-orange-600 flex items-center gap-2">
          <i class="fa-solid fa-location-dot"></i>
          <span>Địa chỉ nhận hàng</span>
        </h2>
        <div class="flex items-center gap-2">
          <button type="button" class="btn-outline !py-1.5 !px-3 !text-xs" data-act="addr-open-form">
            <i class="fa-solid fa-plus text-orange-500"></i> Thêm địa chỉ mới
          </button>
          <button type="button" class="btn-outline !py-1.5 !px-3 !text-xs !border-orange-300 !text-orange-600 hover:!bg-orange-50" data-act="addr-open-book">
            Thay đổi (${state.addresses.length})
          </button>
        </div>
      </div>

      <div class="rounded-2xl border border-slate-200/90 bg-slate-50/60 p-4">
        <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span class="font-extrabold text-base text-slate-900">${esc(selected.name)}</span>
              <span class="text-slate-300">|</span>
              <span class="text-sm font-semibold text-slate-600">${esc(formatPhoneVN(selected.phone))}</span>
              ${selected.isDefault ? '<span class="addr-tag addr-tag-default">Mặc định</span>' : ''}
              ${addrTypeBadge(selected.type)}
              ${!selected.isLegacy ? '<span class="addr-tag addr-tag-verified"><i class="fa-solid fa-circle-check"></i> Đã sáp nhập (2 cấp)</span>' : ''}
            </div>
            <p class="mt-1.5 text-sm text-slate-700 leading-relaxed font-medium">${esc(selected.fullAddress)}</p>
          </div>
          <button type="button" class="self-start text-xs font-bold text-sky-600 hover:text-sky-700 hover:underline shrink-0 py-1"
                  data-act="addr-edit" data-id="${esc(selected.id)}">
            <i class="fa-regular fa-pen-to-square mr-1"></i>Cập nhật
          </button>
        </div>

        ${selected.isLegacy ? `
        <div class="mt-3 rounded-xl border border-amber-300/80 bg-amber-50 p-3 text-xs text-amber-950">
          <div class="flex items-start gap-2.5">
            <i class="fa-solid fa-triangle-exclamation text-amber-500 text-sm mt-0.5 shrink-0"></i>
            <div class="flex-1 min-w-0">
              <div class="font-bold text-amber-900">Chưa cập nhật theo đơn vị hành chính mới (bỏ cấp Quận/Huyện)</div>
              ${canOneClickUpgrade
                ? `<div class="mt-1 text-amber-800">Gợi ý chuyển đổi tự động: <b class="text-slate-900">${esc(sug.fullAddress)}</b></div>
                   <div class="mt-2 flex flex-wrap gap-2">
                     <button type="button" class="btn-primary !py-1.5 !px-3 !text-xs" data-act="addr-apply-suggest" data-id="${esc(selected.id)}">
                       <i class="fa-solid fa-wand-magic-sparkles"></i> Cập nhật sang địa chỉ mới
                     </button>
                     <button type="button" class="btn-outline !py-1.5 !px-3 !text-xs bg-white" data-act="addr-edit-suggest" data-id="${esc(selected.id)}">
                       Kiểm tra &amp; chỉnh sửa
                     </button>
                   </div>`
                : `<div class="mt-1 text-amber-800">Hãy chọn lại Tỉnh/Thành phố và Phường/Xã/Đặc khu mới để đảm bảo giao hàng chính xác.</div>
                   <button type="button" class="mt-2 btn-outline !py-1.5 !px-3 !text-xs bg-white !border-amber-400 !text-amber-900" data-act="addr-edit-suggest" data-id="${esc(selected.id)}">
                     <i class="fa-solid fa-location-crosshairs text-orange-500"></i> Chọn Phường/Xã theo địa giới mới
                   </button>`}
            </div>
          </div>
        </div>` : ''}
      </div>

      <!-- Trường ẩn đồng bộ để gửi đơn hàng -->
      <input type="hidden" id="f-name" name="name" value="${esc(selected.name)}">
      <input type="hidden" id="f-phone" name="phone" value="${esc(selected.phone)}">
      <input type="hidden" id="f-address" name="address" value="${esc(selected.fullAddress)}">
      <p class="field-err hidden" data-err="name"></p>
      <p class="field-err hidden" data-err="phone"></p>
      <p class="field-err" data-err="address"></p>
    `;
    return;
  }

  // Trường hợp khách chưa có địa chỉ lưu sẵn (hoặc khách vãng lai đang xem giỏ)
  const C = state.inlineAddress;
  const u = state.user;
  const initName = ($('#f-name') && $('#f-name').type !== 'hidden' ? $('#f-name').value : '') || (u ? u.name : '');
  const initPhone = ($('#f-phone') && $('#f-phone').type !== 'hidden' ? $('#f-phone').value : '') || (u ? u.phone : '');

  box.innerHTML = `
    <div class="flex items-center justify-between flex-wrap gap-2 mb-3">
      <div>
        <h2 class="font-extrabold text-lg text-orange-600 flex items-center gap-2">
          <i class="fa-solid fa-location-dot"></i>
          <span>Địa chỉ nhận hàng</span>
        </h2>
        <p class="text-xs text-slate-500 mt-0.5">Áp dụng địa giới hành chính 2 cấp mới: <b>Tỉnh/Thành phố → Phường/Xã/Đặc khu</b></p>
      </div>
      <button type="button" class="text-xs font-bold text-orange-600 hover:underline" data-act="addr-toggle-legacy" data-ctx="inline" aria-expanded="${C.legacyOpen ? 'true' : 'false'}">
        <i class="fa-solid fa-wand-magic-sparkles mr-1"></i>${C.legacyOpen ? 'Ẩn tra cứu địa chỉ cũ' : 'Tra cứu từ địa chỉ cũ (Quận/Huyện)'}
      </button>
    </div>

    ${C.legacyOpen ? `
    <div class="mb-4 rounded-xl border border-orange-200 bg-orange-50/60 p-3">
      <label class="block text-xs font-bold text-orange-800 mb-1.5" for="inline-legacy-inp">Nhập địa chỉ cũ (trước sáp nhập) để tự động điền Tỉnh/Thành &amp; Phường/Xã mới:</label>
      <div class="flex gap-2">
        <input id="inline-legacy-inp" type="text" class="inp !py-2 !text-sm flex-1" placeholder="VD: 25 Lê Lợi, P. Bến Nghé, Q.1, TP.HCM">
        <button type="button" class="btn-outline !py-2 !px-3 !text-xs shrink-0 bg-white" data-act="addr-run-legacy" data-ctx="inline">
          <i class="fa-solid fa-bolt text-orange-500"></i> Chuyển đổi
        </button>
      </div>
    </div>` : ''}

    <div class="grid sm:grid-cols-2 gap-x-4 gap-y-1.5">
      <div>
        <label class="lbl" for="f-name">Họ và tên người nhận *</label>
        <input id="f-name" name="name" type="text" class="inp" autocomplete="name" required value="${esc(initName)}" placeholder="Nguyễn Văn A" aria-describedby="err-f-name">
        <p id="err-f-name" class="field-err" data-err="name"></p>
      </div>
      <div>
        <label class="lbl" for="f-phone">Số điện thoại *</label>
        <input id="f-phone" name="phone" type="tel" inputmode="numeric" maxlength="10" class="inp" autocomplete="tel" required value="${esc(initPhone)}" placeholder="0912345678" aria-describedby="err-f-phone">
        <p id="err-f-phone" class="field-err" data-err="phone"></p>
      </div>

      <div class="sm:col-span-2">
        <label id="lbl-inline-region" class="lbl">Tỉnh/Thành phố, Phường/Xã/Đặc khu *</label>
        ${renderRegionPickerHTML('inline', { labelId: 'lbl-inline-region', errId: 'err-inline-region' })}
        <p id="err-inline-region" class="field-err" data-err="region"></p>
      </div>

      <div class="sm:col-span-2">
        <label class="lbl" for="f-street">Địa chỉ cụ thể (Số nhà, tên đường, tòa nhà, thôn/ấp) *</label>
        <input id="f-street" name="street" type="text" class="inp" autocomplete="address-line1" required value="${esc(C.street)}" placeholder="VD: Số 25 đường Lê Lợi, Tòa nhà A..." aria-describedby="err-f-address">
        <input type="hidden" id="f-address" name="address" value="">
        <p id="err-f-address" class="field-err" data-err="address"></p>
      </div>

      <div class="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-1">
        <fieldset class="flex items-center gap-2">
          <legend class="text-xs font-semibold text-slate-600 float-left mr-1 py-1">Loại địa chỉ:</legend>
          <label class="addr-type-radio">
            <input type="radio" name="inlineAddrType" value="home" class="addr-sr-only" ${C.type !== 'office' ? 'checked' : ''}>
            <span><i class="fa-solid fa-house mr-1"></i>Nhà riêng</span>
          </label>
          <label class="addr-type-radio">
            <input type="radio" name="inlineAddrType" value="office" class="addr-sr-only" ${C.type === 'office' ? 'checked' : ''}>
            <span><i class="fa-solid fa-building mr-1"></i>Văn phòng</span>
          </label>
        </fieldset>
        <div id="inline-addr-preview" class="hidden text-xs text-slate-600 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200">
          <i class="fa-solid fa-map-pin text-orange-500 mr-1"></i><b id="inline-addr-preview-text" class="text-slate-900"></b>
        </div>
      </div>
    </div>
  `;
  syncInlineCheckoutAddress();
}

function renderSummary() {
  const curCoupon = activeCheckoutCoupon();
  const t = activeCheckoutTotals(), c = curCoupon ? COUPONS[curCoupon] : null;
  const availCoupons = publicCouponEntries();
  const toFree = Math.max(0, FREE_SHIP_FROM - t.subtotal), pct = Math.min(100, Math.round(t.subtotal / FREE_SHIP_FROM * 100));
  $('#cartSummary').innerHTML = `
  <div class="bg-white rounded-2xl shadow-card p-5 sm:p-6">
    <h2 class="font-extrabold text-lg mb-4"><i class="fa-solid fa-receipt text-orange-500 mr-2"></i>Tóm tắt đơn hàng</h2>
    ${c ? `<div class="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 mb-3">
        <div class="text-sm"><span class="font-extrabold text-emerald-700"><i class="fa-solid fa-ticket mr-1"></i>${esc(curCoupon)}</span>${c.secretApplied ? `<span class="ml-1.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-violet-100 text-violet-700">Mã bí mật</span>` : ''}<div class="text-xs text-emerald-700/80">${esc(c.label)}</div></div>
        <button type="button" class="text-xs font-semibold text-slate-500 hover:text-red-600" data-act="coupon-remove">Gỡ</button></div>`
      : `<label class="lbl" for="couponInput">Mã giảm giá / Voucher</label>
         <div class="flex gap-2"><input id="couponInput" class="inp uppercase" placeholder="Nhập mã công khai hoặc mã bí mật..." autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false"><button type="button" class="btn-outline shrink-0" data-act="coupon-apply">Áp dụng</button></div>
         <p id="couponErr" class="field-err"></p>
         ${availCoupons.length
           ? `<div class="mb-3">
                <div class="text-[11px] font-semibold text-slate-500 mb-1.5">Kho ưu đãi của bạn (bấm để chọn nhanh):</div>
                <div class="flex flex-wrap gap-1.5">
                  ${availCoupons.map(([code, vc]) => {
                    const eligible = !vc.min || t.subtotal >= vc.min;
                    return `<button type="button" data-act="coupon-quick-apply" data-code="${esc(code)}" title="${esc(vc.label)}" class="text-xs px-2.5 py-1 rounded-lg border font-bold transition ${eligible ? 'border-orange-200 bg-orange-50 text-orange-700 hover:bg-orange-100' : 'border-slate-200 bg-slate-50 text-slate-400 hover:border-slate-300'}"><i class="fa-solid fa-ticket mr-1" aria-hidden="true"></i>${esc(code)}</button>`;
                  }).join('')}
                </div>
              </div>`
           : `<p class="text-xs text-slate-400 mb-3">Có mã ưu đãi riêng? Hãy nhập trực tiếp vào ô trên để áp dụng.</p>`}`}
    ${t.couponNote ? `<p class="text-xs text-amber-600 mb-3"><i class="fa-solid fa-circle-info mr-1"></i>${esc(t.couponNote)}</p>` : ''}
    <dl class="space-y-2.5 text-sm">
      <div class="flex justify-between"><dt class="text-slate-600">Tạm tính</dt><dd class="font-semibold">${vnd(t.subtotal)}</dd></div>
      <div class="flex justify-between"><dt class="text-slate-600">Giảm giá</dt><dd class="font-semibold ${t.discount - t.tierDiscount ? 'text-emerald-600' : ''}">${t.discount - t.tierDiscount ? '-' + vnd(t.discount - t.tierDiscount) : '0₫'}</dd></div>
      ${t.tierDiscount ? `<div class="flex justify-between"><dt class="text-slate-600"><i class="fa-solid fa-medal text-amber-500 mr-1"></i>Hạng ${esc(state.tier.name)} (-${state.tier.percent}%)</dt><dd class="font-semibold text-emerald-600">-${vnd(t.tierDiscount)}</dd></div>` : ''}
      <div class="flex justify-between"><dt class="text-slate-600">Phí vận chuyển</dt><dd class="font-semibold ${t.shipping ? '' : 'text-emerald-600'}">${t.shipping ? vnd(t.shipping) : 'Miễn phí'}</dd></div>
      <div class="flex justify-between items-baseline pt-3 border-t border-slate-100"><dt class="font-bold text-base">Tổng thanh toán</dt><dd class="text-2xl font-black text-orange-600">${vnd(t.total)}</dd></div>
    </dl>
    ${toFree > 0 && !(c && c.type === 'ship') ? `<div class="mt-4"><div class="text-xs text-slate-600 mb-1.5">Mua thêm <b class="text-orange-600">${vnd(toFree)}</b> để được <b>miễn phí vận chuyển</b></div>
      <div class="h-2 rounded-full bg-slate-100 overflow-hidden"><div class="h-full bg-grad rounded-full" style="width:${pct}%"></div></div></div>` : ''}
    <div id="checkoutSubmitWrap" class="mt-5"></div>
    <p class="text-[11px] text-slate-400 text-center mt-3">Bằng việc đặt hàng, bạn đồng ý với chính sách đổi trả &amp; bảo hành của APEX SPORT.</p>
  </div>`;
  syncCheckoutSubmitArea();
}

function updateQR() {
  ensureCheckoutQrSession();
}

/* ---- Kiểm tra dữ liệu form đặt hàng ---- */
const VALIDATORS = {
  name: v => v.trim().split(/\s+/).filter(Boolean).length >= 2 ? '' : 'Vui lòng nhập họ và tên đầy đủ (tối thiểu 2 từ).',
  phone: v => /^0\d{9}$/.test(v.trim()) ? '' : 'Số điện thoại phải gồm đúng 10 chữ số và bắt đầu bằng số 0.',
  email: v => checkEmailFormat(v, false),
  address: v => v.trim().length >= 10 ? '' : 'Địa chỉ quá ngắn - vui lòng nhập chi tiết (tối thiểu 10 ký tự).'
};

function setFieldError(name, msg) {
  const el = name === 'region' ? $('#region-btn-inline') : (name === 'address' && $('#f-street') ? $('#f-street') : $('#f-' + name));
  const err = $(`[data-err="${name}"]`);
  if (el && el.classList) {
    el.classList.toggle('is-invalid', !!msg);
    el.setAttribute('aria-invalid', msg ? 'true' : 'false');
  }
  if (err) err.textContent = msg || '';
}

function validateField(name) {
  const inp = $('#f-' + name);
  if (!inp || !VALIDATORS[name]) return true;
  const msg = VALIDATORS[name](inp.value);
  setFieldError(name, msg);
  return !msg;
}

let checkoutBusy = false;
async function submitCheckout({ holdPendingPayment = false } = {}) {
  if (checkoutBusy) return false;
  if (!requirePerm('cart.use', 'Chỉ tài khoản khách hàng mới được đặt hàng.')) return false;
  checkoutBusy = true;
  try {
  await flushPendingCartQtyInputs();
  if (!can('order.place')) {
    openAuthModal('login', 'Vui lòng đăng nhập để đặt hàng. Thông tin bạn đã nhập sẽ được giữ nguyên.', () => {
      if (!can('order.place')) return;
      renderCheckoutAddressSection();
      prefillCheckout();
      renderCheckoutAuth();
      renderSummary();
      updateQR();
      toast('Đã đăng nhập - bạn có thể hoàn tất thanh toán ngay.', 'success');
    });
    return false;
  }

  const selected = getSelectedCheckoutAddress();
  if (!validateField('email')) {
    $('#f-email')?.focus();
    toast('Vui lòng kiểm tra lại địa chỉ email', 'error');
    return false;
  }

  let customer;
  if (selected) {
    if (!selected.name || !selected.phone || (selected.fullAddress || '').trim().length < 10) {
      toast('Địa chỉ nhận hàng chưa đầy đủ. Vui lòng cập nhật lại địa chỉ.', 'error');
      openAddressFormModal(selected.id, true);
      return false;
    }
    customer = {
      name: selected.name,
      phone: selected.phone,
      email: $('#f-email').value.trim(),
      address: selected.fullAddress,
      ...(selected.provinceCode && selected.wardCode ? {
        provinceCode: selected.provinceCode,
        wardCode: selected.wardCode,
        street: selected.street,
        addressType: selected.type
      } : {}),
      note: $('#f-note').value.trim()
    };
  } else {
    syncInlineCheckoutAddress();
    const C = state.inlineAddress;
    const directAddr = ($('#f-address')?.value || '').trim();
    const streetVal = ($('#f-street')?.value || '').trim();
    const okName = validateField('name');
    const okPhone = validateField('phone');

    let okRegion = true, okStreet = true;
    // Cho phép đặt hàng khi đã chọn đủ 2 cấp hành chính + địa chỉ cụ thể, HOẶC khi #f-address đã có chuỗi hợp lệ
    if (C.provinceCode || C.wardCode || !directAddr || streetVal) {
      if (!C.provinceCode || !C.wardCode) {
        if (!streetVal && directAddr.length >= 10) {
          // Trường hợp điền trực tiếp vào #f-address (tương thích tự động hóa / autofill)
          okRegion = true;
          okStreet = true;
        } else {
          setFieldError('region', !C.provinceCode ? 'Vui lòng chọn Tỉnh/Thành phố.' : 'Vui lòng chọn Phường/Xã/Đặc khu.');
          okRegion = false;
        }
      } else {
        setFieldError('region', '');
      }
      if (C.provinceCode && C.wardCode && streetVal.length < 2) {
        setFieldError('address', 'Vui lòng nhập số nhà, tên đường hoặc thôn/ấp cụ thể.');
        okStreet = false;
      } else if (okRegion) {
        setFieldError('address', '');
      }
    }

    if (!okName || !okPhone || !okRegion || !okStreet) {
      const firstEl = !okName ? $('#f-name') : !okPhone ? $('#f-phone') : !okRegion ? $('#region-btn-inline') : $('#f-street');
      firstEl?.focus();
      toast('Vui lòng điền đầy đủ thông tin địa chỉ nhận hàng', 'error');
      return false;
    }

    const addrType = ($('input[name="inlineAddrType"]:checked') || {}).value === 'office' ? 'office' : 'home';
    customer = {
      name: $('#f-name').value.trim().replace(/\s+/g, ' '),
      phone: $('#f-phone').value.trim(),
      email: $('#f-email').value.trim(),
      address: $('#f-address').value.trim(),
      ...(C.provinceCode && C.wardCode ? {
        provinceCode: C.provinceCode,
        wardCode: C.wardCode,
        street: streetVal,
        addressType: addrType
      } : {}),
      note: $('#f-note').value.trim()
    };
  }

  const payment = $('input[name="payment"]:checked').value;
  if (payment === 'QR' && !holdPendingPayment) {
    if (!state.qrSession || !state.qrSession.orderCode || !state.qrSession.paid) {
      toast('Vui lòng quét mã VietQR để thanh toán tự động, hoặc bấm "Đưa về Đang thanh toán (10 phút)".', 'info');
      return false;
    }
  }
  const buyMode = isBuyNowMode();
  const buyPayload = buyMode && state.buyNow ? {
    pid: state.buyNow.pid,
    option: state.buyNow.option,
    color: state.buyNow.color,
    qty: state.buyNow.qty,
    couponCode: state.buyNow.coupon || null
  } : null;
  const extraOpts = payment === 'QR'
    ? {
        ...(state.qrSession?.orderCode ? { qrOrderCode: state.qrSession.orderCode } : {}),
        ...(holdPendingPayment ? { holdPendingPayment: true } : {})
      }
    : {};
  const order = await placeOrder(customer, payment, buyPayload, extraOpts);
  if (!order) { renderCart(); return false; }
  state.qrSession = null;
  $('#checkoutForm').reset();
  state.inlineAddress = { provinceCode: '', wardCode: '', street: '', type: 'home', pickerOpen: false, pickerTab: 'province', pickerQ: '', legacyOpen: false };
  ['name', 'phone', 'email', 'region', 'address'].forEach(n => setFieldError(n, ''));
  if (buyMode) clearBuyNow();
  updateCartBadge(!buyMode);
  if (order.awaitingPayment) {
    state.account.tab = 'orders';
    go('account');
    toast('Đơn hàng đã chuyển sang Đang thanh toán (giữ 10 phút). Quá 10 phút chưa thanh toán đơn sẽ tự biến mất.', 'info');
    await openPendingOrderQrModal(order.id);
    return true;
  }
  if (buyMode) {
    history.replaceState(null, '', '#shop');
    showView('shop');
  } else {
    renderCart();
  }
  showOrderSuccess(order);
  return true;
  } finally {
    checkoutBusy = false;
  }
}

function showOrderSuccess(o) {
  const isPaidQr = o.payment === 'QR' && o.paymentStatus === 'paid';
  openModal('modal-success', `
    <div class="p-6 sm:p-8 text-center">
      <div class="w-20 h-20 mx-auto grid place-items-center rounded-full bg-emerald-100 text-emerald-500 text-4xl" style="animation:popIn .6s cubic-bezier(.25,1,.5,1) both"><i class="fa-solid fa-circle-check"></i></div>
      <h2 class="mt-4 text-2xl font-black text-slate-900">${isPaidQr ? 'Thanh toán thành công!' : 'Đặt hàng thành công!'}</h2>
      <p class="text-slate-600 mt-1">${isPaidQr
        ? `Đã nhận đủ <b>${vnd(o.total)}</b> của <b>${esc(o.customer.name)}</b> — đơn hàng của bạn đã được tạo tự động!`
        : `Cảm ơn <b>${esc(o.customer.name)}</b>, APEX SPORT sẽ sớm liên hệ để xác nhận đơn.`}</p>
      <div class="mt-4 inline-block px-4 py-2 rounded-xl bg-orange-50 border border-orange-200">
        <span class="text-xs text-slate-500">Mã đơn hàng</span><div class="text-xl font-black text-orange-600 font-mono">${esc(o.code)}</div>
      </div>
      <div class="mt-3 text-xs text-slate-500"><i class="fa-solid fa-location-dot text-orange-500 mr-1"></i>Giao đến: <b class="text-slate-700">${esc(o.customer.address)}</b></div>
      <div class="mt-4 text-left rounded-2xl bg-slate-50 p-4 text-sm space-y-2">
        ${o.items.map(i => `<div class="flex justify-between gap-3"><span class="min-w-0"><span class="font-semibold line-clamp-1">${esc(i.name)}</span><span class="text-xs text-slate-500">${esc([i.option, i.color].filter(Boolean).join(' · '))} × ${i.qty}</span></span><span class="font-semibold shrink-0">${vnd(i.price * i.qty)}</span></div>`).join('')}
        <div class="border-t border-slate-200 pt-2 flex justify-between font-extrabold text-base"><span>Tổng thanh toán</span><span class="text-orange-600">${vnd(o.total)}</span></div>
      </div>
      <p class="mt-4 text-sm ${isPaidQr ? 'text-emerald-700 font-semibold' : 'text-slate-600'}">${isPaidQr
        ? `<i class="fa-solid fa-circle-check mr-1 text-emerald-500"></i>Đã thanh toán qua VietQR Vietcombank · Chờ Shop xác nhận &amp; chuẩn bị hàng.`
        : o.payment === 'QR'
          ? `<i class="fa-solid fa-qrcode mr-1 text-sky-500"></i>Vui lòng chuyển khoản với nội dung <b class="font-mono">${esc(o.code)}</b>.`
          : `<i class="fa-solid fa-money-bill-wave mr-1 text-emerald-500"></i>Bạn sẽ thanh toán <b>${vnd(o.total)}</b> khi nhận hàng.`}</p>
      <div class="mt-6 grid grid-cols-2 gap-3">
        <button type="button" class="btn-outline" data-act="success-home">Về trang chủ</button>
        <button type="button" class="btn-primary" data-act="success-shop">Tiếp tục mua sắm</button>
      </div>
    </div>`);
}

/* Khung thông báo tài khoản phía trên form đặt hàng */
function renderCheckoutAuth() {
  const box = $('#checkoutAuth');
  if (!box) return;
  const u = state.user;
  box.innerHTML = u
    ? `<div class="flex items-center gap-3 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-sm">
        <i class="fa-solid fa-circle-user text-emerald-500 text-lg"></i>
        <div class="min-w-0 flex-1">Đặt hàng với tài khoản <b>${esc(u.name)}</b> <span class="text-slate-500">(${esc(u.email)})</span></div>
      </div>`
    : `<div class="flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm">
        <i class="fa-solid fa-circle-info text-amber-500 text-xl"></i>
        <div class="flex-1 min-w-[200px] text-amber-900">Bạn cần <b>đăng nhập</b> để đặt hàng và lưu sổ địa chỉ nhận hàng.</div>
        <button type="button" class="btn-primary !py-2 !px-4 text-sm" data-act="open-auth" data-tab="login">Đăng nhập</button>
        <button type="button" class="btn-outline !py-2 !px-4 text-sm" data-act="open-auth" data-tab="register">Đăng ký</button>
      </div>`;
}

/* Điền sẵn thông tin giao hàng từ hồ sơ (chỉ ô đang trống) */
function prefillCheckout() {
  const u = state.user;
  if (!u) return;
  const emailEl = document.getElementById('f-email');
  if (emailEl && !emailEl.value && u.email) emailEl.value = u.email;
  if (!getSelectedCheckoutAddress()) {
    const map = { name: u.name, phone: u.phone };
    Object.entries(map).forEach(([k, v]) => {
      const el = document.getElementById('f-' + k);
      if (el && !el.value && v) el.value = v;
    });
  }
}

/* Xóa thông tin giao hàng đã nhập/điền sẵn (gọi khi đăng xuất để không lộ dữ liệu của tài khoản trước) */
function resetCheckoutForm() {
  const f = $('#checkoutForm');
  clearBuyNow();
  state.selectedAddressId = null;
  state.inlineAddress = { provinceCode: '', wardCode: '', street: '', type: 'home', pickerOpen: false, pickerTab: 'province', pickerQ: '', legacyOpen: false };
  if (!f) return;
  f.reset();
  ['name', 'phone', 'email', 'region', 'address'].forEach(n => setFieldError(n, ''));
  $('#qrPanel').classList.add('hidden');
}
