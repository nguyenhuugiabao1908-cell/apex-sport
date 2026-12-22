'use strict';
/* addresses.js
   Sổ địa chỉ giao hàng kiểu Shopee / Lazada theo mô hình hành chính 2 cấp sau sáp nhập
   (34 Tỉnh/Thành phố -> Phường/Xã/Đặc khu, bỏ cấp Quận/Huyện). */

function getSelectedCheckoutAddress() {
  if (!state.user || !state.addresses.length) return null;
  return state.addresses.find(a => a.id === state.selectedAddressId)
    || state.addresses.find(a => a.isDefault)
    || state.addresses[0]
    || null;
}

function getUserAddress(id) {
  return state.addresses.find(a => a.id === id) || null;
}

function formatPhoneVN(phone) {
  const s = String(phone || '').replace(/\D/g, '');
  if (/^0\d{9}$/.test(s)) return `(+84) ${s.slice(1, 4)} ${s.slice(4, 7)} ${s.slice(7)}`;
  return phone || '';
}

function addrTypeBadge(type) {
  return type === 'office'
    ? `<span class="addr-tag addr-tag-office"><i class="fa-solid fa-building"></i> Văn phòng</span>`
    : `<span class="addr-tag addr-tag-home"><i class="fa-solid fa-house"></i> Nhà riêng</span>`;
}

/* ---- Bộ chọn địa giới 2 cấp kiểu Shopee / Lazada (Tỉnh/Thành phố -> Phường/Xã/Đặc khu) ---- */
function getPickerCtx(ctxKey) {
  return ctxKey === 'inline' ? state.inlineAddress : state.addrModal;
}

function renderRegionPickerListHTML(ctxKey) {
  const ctx = getPickerCtx(ctxKey);
  const q = vnNorm(ctx.pickerQ || '');
  if (ctx.pickerTab === 'ward' && ctx.provinceCode) {
    const prov = getProvinceByCode(ctx.provinceCode);
    const allWards = getWardsByProvince(ctx.provinceCode);
    const filtered = q
      ? allWards.filter(w => vnNorm(w.name).includes(q) || stripAdminPrefix(w.name).includes(q))
      : allWards;
    if (!filtered.length) {
      return `<div class="p-6 text-center text-sm text-slate-500">
        Không tìm thấy Phường/Xã/Đặc khu nào khớp với “<b>${esc(ctx.pickerQ)}</b>” tại ${esc(prov ? prov.name : '')}.
        <div class="text-xs text-slate-400 mt-1">Gợi ý: Nếu bạn chỉ nhớ tên Phường/Quận cũ trước sáp nhập, hãy dùng mục <b>Chuyển từ địa chỉ cũ</b> phía trên.</div>
      </div>`;
    }
    return `<div class="px-3 py-2 bg-slate-50 border-b border-slate-100 text-xs text-slate-500 flex items-center justify-between">
        <span>Thuộc <b class="text-slate-700">${esc(prov ? prov.name : '')}</b> (${allWards.length} đơn vị cấp xã)</span>
        <button type="button" class="text-orange-600 font-semibold hover:underline" data-act="addr-picker-tab" data-ctx="${ctxKey}" data-tab="province">Đổi Tỉnh/Thành</button>
      </div>
      <div class="max-h-60 overflow-y-auto divide-y divide-slate-50">
        ${filtered.map(w => {
          const on = w.code === ctx.wardCode;
          return `<button type="button" class="addr-opt-row ${on ? 'on' : ''}" data-act="addr-pick-ward" data-ctx="${ctxKey}" data-code="${esc(w.code)}">
            <span class="truncate">${esc(w.name)}</span>
            ${on ? '<i class="fa-solid fa-check text-orange-600 shrink-0"></i>' : ''}
          </button>`;
        }).join('')}
      </div>`;
  }

  // Tab Tỉnh / Thành phố (34)
  const filteredProvs = q
    ? VN_PROVINCES.filter(p =>
        vnNorm(p.name).includes(q) ||
        vnNorm(p.short).includes(q) ||
        (p.aliases && p.aliases.some(a => vnNorm(a).includes(q))) ||
        (p.merged && p.merged.some(m => vnNorm(m).includes(q))))
    : VN_PROVINCES;

  if (!filteredProvs.length) {
    return `<div class="p-6 text-center text-sm text-slate-500">Không tìm thấy Tỉnh/Thành phố phù hợp với “<b>${esc(ctx.pickerQ)}</b>”.</div>`;
  }

  return `<div class="max-h-64 overflow-y-auto divide-y divide-slate-50">
    ${filteredProvs.map(p => {
      const on = p.code === ctx.provinceCode;
      const matchedOld = q && p.merged ? p.merged.find(m => vnNorm(m).includes(q)) : null;
      const subText = p.merged && p.merged.length
        ? `Gồm ${p.short}, ${p.merged.join(', ')} trước sáp nhập`
        : (p.type === 'city' ? 'Thành phố trực thuộc Trung ương' : 'Giữ nguyên địa giới tỉnh');
      return `<button type="button" class="addr-opt-row ${on ? 'on' : ''}" data-act="addr-pick-prov" data-ctx="${ctxKey}" data-code="${esc(p.code)}">
        <div class="min-w-0">
          <div class="font-semibold text-sm flex items-center gap-2">
            <span class="truncate">${esc(p.name)}</span>
            ${matchedOld ? `<span class="px-1.5 py-0.5 rounded bg-orange-100 text-orange-700 text-[10px] font-bold shrink-0">Từ ${esc(matchedOld)} cũ</span>` : ''}
          </div>
          <div class="text-[11px] text-slate-400 truncate">${esc(subText)}</div>
        </div>
        <i class="fa-solid ${on ? 'fa-check text-orange-600' : 'fa-chevron-right text-slate-300 text-xs'} shrink-0"></i>
      </button>`;
    }).join('')}
  </div>`;
}

function renderRegionPickerHTML(ctxKey, { labelId, errId, errMsg = '' }) {
  const ctx = getPickerCtx(ctxKey);
  const prov = getProvinceByCode(ctx.provinceCode);
  const ward = prov ? getWardByCode(prov.code, ctx.wardCode) : null;
  const displayHTML = prov && ward
    ? `<span class="text-slate-900 font-semibold">${esc(prov.name)}</span><span class="text-slate-400 mx-1.5">/</span><span class="text-orange-600 font-semibold">${esc(ward.name)}</span>`
    : prov
      ? `<span class="text-slate-900 font-semibold">${esc(prov.name)}</span><span class="text-slate-400 mx-1.5">/</span><span class="text-amber-600 font-medium">Chọn Phường/Xã/Đặc khu...</span>`
      : `<span class="text-slate-400">Chọn Tỉnh/Thành phố, Phường/Xã/Đặc khu</span>`;

  const provTabId = `tab-prov-${ctxKey}`;
  const wardTabId = `tab-ward-${ctxKey}`;
  const isWardTab = ctx.pickerTab === 'ward' && !!prov;

  return `
  <div class="addr-picker-wrap relative" data-picker-ctx="${ctxKey}">
    <div class="flex items-center gap-1.5">
      <button type="button" id="region-btn-${ctxKey}" class="addr-region-btn ${errMsg ? 'is-invalid' : ''} ${ctx.pickerOpen ? 'is-open' : ''}"
              data-act="addr-toggle-picker" data-ctx="${ctxKey}"
              aria-labelledby="${labelId} region-btn-${ctxKey}"
              aria-expanded="${ctx.pickerOpen ? 'true' : 'false'}"
              aria-invalid="${errMsg ? 'true' : 'false'}"
              ${errId ? `aria-describedby="${errId}"` : ''}>
        <i class="fa-solid fa-map-location-dot text-orange-500 shrink-0"></i>
        <span class="flex-1 text-left truncate text-sm">${displayHTML}</span>
        <i class="fa-solid fa-chevron-down text-xs text-slate-400 transition-transform ${ctx.pickerOpen ? 'rotate-180 text-orange-500' : ''}"></i>
      </button>
      ${prov ? `<button type="button" class="w-10 h-10 shrink-0 grid place-items-center rounded-xl border border-slate-200 text-slate-400 hover:text-red-500 hover:border-red-200 bg-white transition" data-act="addr-clear-region" data-ctx="${ctxKey}" aria-label="Xóa khu vực đã chọn" title="Chọn lại khu vực"><i class="fa-solid fa-xmark"></i></button>` : ''}
    </div>

    ${ctx.pickerOpen ? `
    <div class="addr-picker-panel mt-1.5 rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden z-40">
      <div class="p-2.5 border-b border-slate-100 bg-slate-50/70">
        <div class="relative">
          <i class="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
          <input type="search" class="inp !pl-8 !py-2 !text-sm" data-addr-search="${ctxKey}"
                 value="${esc(ctx.pickerQ || '')}"
                 placeholder="${isWardTab ? 'Tìm Phường, Xã, Đặc khu...' : 'Tìm Tỉnh/Thành (hoặc tên tỉnh cũ: Bình Dương, Quảng Nam...)'}"
                 autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false">
        </div>
      </div>
      <div class="addr-tablist" role="tablist" aria-label="Cấp đơn vị hành chính">
        <button type="button" role="tab" id="${provTabId}" class="addr-tab"
                aria-selected="${!isWardTab ? 'true' : 'false'}"
                data-act="addr-picker-tab" data-ctx="${ctxKey}" data-tab="province">
          1. Tỉnh / Thành phố (34)
        </button>
        <button type="button" role="tab" id="${wardTabId}" class="addr-tab"
                aria-selected="${isWardTab ? 'true' : 'false'}"
                ${prov ? '' : 'disabled'}
                data-act="addr-picker-tab" data-ctx="${ctxKey}" data-tab="ward">
          2. Phường / Xã / Đặc khu
        </button>
      </div>
      <div role="tabpanel" aria-labelledby="${isWardTab ? wardTabId : provTabId}" data-picker-list="${ctxKey}">
        ${renderRegionPickerListHTML(ctxKey)}
      </div>
    </div>` : ''}
  </div>`;
}

function rerenderRegionPicker(ctxKey, focusSearch = false) {
  const wrap = $(`.addr-picker-wrap[data-picker-ctx="${ctxKey}"]`);
  if (!wrap) return;
  const labelId = ctxKey === 'inline' ? 'lbl-inline-region' : 'lbl-modal-region';
  const errId = ctxKey === 'inline' ? 'err-inline-region' : 'err-modal-region';
  const errEl = document.getElementById(errId);
  const errMsg = errEl ? errEl.textContent : '';
  wrap.outerHTML = renderRegionPickerHTML(ctxKey, { labelId, errId, errMsg });
  if (ctxKey === 'modal') updateAddressModalPreview();
  else syncInlineCheckoutAddress();
  if (focusSearch) {
    const inp = $(`input[data-addr-search="${ctxKey}"]`);
    if (inp) inp.focus();
  }
}

function updateRegionSearchListOnly(ctxKey) {
  const listEl = $(`[data-picker-list="${ctxKey}"]`);
  if (listEl) listEl.innerHTML = renderRegionPickerListHTML(ctxKey);
}

function closeAllAddrPickers() {
  let changed = false;
  if (state.addrModal.pickerOpen) { state.addrModal.pickerOpen = false; rerenderRegionPicker('modal'); changed = true; }
  if (state.inlineAddress.pickerOpen) { state.inlineAddress.pickerOpen = false; rerenderRegionPicker('inline'); changed = true; }
  return changed;
}

/* ---- Hộp thoại Sổ địa chỉ ở Checkout ("Địa chỉ của tôi" - chọn địa chỉ nhận hàng) ---- */
function openAddressBookModal() {
  if (!requirePerm('profile.edit', 'Vui lòng đăng nhập để quản lý sổ địa chỉ.')) return;
  const cur = getSelectedCheckoutAddress();
  state.addrBookModal.pickedId = cur ? cur.id : (state.addresses[0]?.id || null);
  renderAddressBookModal();
  openModal('modal-address-book');
}

function renderAddressBookModal() {
  const list = state.addresses;
  const picked = state.addrBookModal.pickedId;
  $('#modal-address-book .modal-content').innerHTML = `
  <form id="addressBookForm" class="flex flex-col max-h-[86vh]">
    <div class="px-6 py-4 border-b border-slate-100 flex items-center justify-between pr-12">
      <div>
        <h2 class="text-lg font-black text-slate-900"><i class="fa-solid fa-location-dot text-orange-500 mr-2"></i>Địa chỉ của tôi</h2>
        <p class="text-xs text-slate-500 mt-0.5">Chọn địa chỉ nhận hàng theo chuẩn hành chính 2 cấp mới</p>
      </div>
    </div>
    <div class="p-5 overflow-y-auto space-y-3 flex-1">
      ${list.length ? list.map(a => {
        const checked = a.id === picked;
        return `
        <div class="rounded-2xl border-2 p-4 transition ${checked ? 'border-orange-500 bg-orange-50/40' : 'border-slate-200 hover:border-orange-300 bg-white'}">
          <div class="flex items-start gap-3">
            <input type="radio" name="pickedAddr" id="pick-${esc(a.id)}" value="${esc(a.id)}"
                   class="accent-orange-500 w-4 h-4 mt-1 shrink-0 cursor-pointer" ${checked ? 'checked' : ''}
                   data-change="addr-book-pick">
            <label for="pick-${esc(a.id)}" class="flex-1 min-w-0 cursor-pointer">
              <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span class="font-bold text-slate-900">${esc(a.name)}</span>
                <span class="text-slate-300">|</span>
                <span class="text-sm text-slate-600 font-medium">${esc(formatPhoneVN(a.phone))}</span>
              </div>
              <p class="text-sm text-slate-700 mt-1 leading-relaxed">${esc(a.fullAddress)}</p>
              <div class="mt-2 flex flex-wrap items-center gap-1.5">
                ${a.isDefault ? '<span class="addr-tag addr-tag-default">Mặc định</span>' : ''}
                ${addrTypeBadge(a.type)}
                ${a.isLegacy
                  ? '<span class="addr-tag bg-amber-100 text-amber-800 border-amber-300"><i class="fa-solid fa-triangle-exclamation"></i> Chưa chuẩn hóa sáp nhập</span>'
                  : '<span class="addr-tag addr-tag-verified"><i class="fa-solid fa-circle-check"></i> Chuẩn 2 cấp</span>'}
              </div>
            </label>
            <button type="button" class="text-xs font-bold text-orange-600 hover:text-orange-700 shrink-0 px-2 py-1 rounded-lg hover:bg-orange-100/60 transition"
                    data-act="addr-edit" data-id="${esc(a.id)}">Cập nhật</button>
          </div>
        </div>`;
      }).join('') : `<div class="text-center py-8 text-slate-500 text-sm">Bạn chưa có địa chỉ đã lưu nào.</div>`}

      <button type="button" class="btn-outline w-full !py-2.5 border-dashed" data-act="addr-open-form">
        <i class="fa-solid fa-plus text-orange-500"></i> Thêm địa chỉ mới
      </button>
    </div>
    <div class="px-6 py-4 border-t border-slate-100 bg-slate-50/60 flex justify-end gap-3 rounded-b-[1.4rem]">
      <button type="button" class="btn-outline" data-act="close-modal">Hủy</button>
      <button type="submit" class="btn-primary" ${list.length ? '' : 'disabled'}>Xác nhận địa chỉ nhận hàng</button>
    </div>
  </form>`;
}

function submitAddressBookModal() {
  const picked = ($('input[name="pickedAddr"]:checked', $('#modal-address-book')) || {}).value;
  if (picked) state.selectedAddressId = picked;
  closeModal('modal-address-book');
  if (state.view === 'cart') renderCart();
  toast('Đã chọn địa chỉ nhận hàng.', 'success');
}

/* ---- Hộp thoại Thêm mới / Cập nhật địa chỉ (dùng chung cho Checkout & Tài khoản) ---- */
function openAddressFormModal(id = null, prefillSuggested = false) {
  if (!requirePerm('profile.edit', 'Vui lòng đăng nhập để lưu địa chỉ giao hàng.')) return;
  const existing = id ? getUserAddress(id) : null;
  const sug = existing && prefillSuggested && existing.suggested ? existing.suggested : null;
  const u = state.user;
  state.addrModal = {
    editingId: existing ? existing.id : null,
    name: existing ? existing.name : (u ? u.name : ''),
    phone: existing ? existing.phone : (u ? u.phone : ''),
    provinceCode: sug ? (sug.provinceCode || '') : (existing ? existing.provinceCode : ''),
    wardCode: sug ? (sug.wardCode || '') : (existing ? existing.wardCode : ''),
    street: sug ? (sug.street || existing.street) : (existing ? (existing.provinceCode ? existing.street : '') : ''),
    type: existing ? existing.type : 'home',
    isDefault: existing ? existing.isDefault : (state.addresses.length === 0),
    lockDefault: existing ? (existing.isDefault && state.addresses.length <= 1) : (state.addresses.length === 0),
    pickerOpen: Boolean(sug && sug.provinceCode && !sug.wardCode),
    pickerTab: (sug && sug.provinceCode && !sug.wardCode) ? 'ward' : 'province',
    pickerQ: '',
    legacyOpen: Boolean(existing && existing.isLegacy && !sug),
    legacyInput: existing && existing.isLegacy ? existing.fullAddress : '',
    legacyNote: sug && sug.matchedFrom ? `Đã đối chiếu từ "${sug.matchedFrom}" sang đơn vị hành chính mới.` : '',
    candidates: existing && existing.candidates ? existing.candidates : [],
    mapShown: false,
    mapLoading: false,
    mapLat: null,
    mapLng: null,
    mapZoom: 17,
    mapMode: 'street',
    mapAccuracy: '',
    mapSignature: '',
    pinAdjusted: false
  };
  destroyAddressPreviewMap();
  renderAddressFormModal();
  openModal('modal-address-form');
  // Nếu đang mở sửa một địa chỉ đã có sẵn đủ 2 cấp + địa chỉ cụ thể, tự động định vị bản đồ ngay
  if (state.addrModal.provinceCode && state.addrModal.wardCode && state.addrModal.street.trim().length >= 2) {
    setTimeout(() => locateAddressOnMap('modal', false), 120);
  }
}

function renderAddressFormModal() {
  const M = state.addrModal;
  const prov = getProvinceByCode(M.provinceCode);
  const ward = prov ? getWardByCode(prov.code, M.wardCode) : null;
  const preview = prov && ward && M.street.trim()
    ? formatFullAddress({ street: M.street, wardName: ward.name, provinceName: prov.name })
    : '';

  $('#modal-address-form .modal-content').innerHTML = `
  <form id="addressModalForm" novalidate aria-labelledby="addrModalTitle" class="p-6 sm:p-7">
    <div class="pr-10">
      <h2 id="addrModalTitle" class="text-xl font-black text-slate-900">
        ${M.editingId ? 'Cập nhật địa chỉ nhận hàng' : 'Thêm địa chỉ nhận hàng mới'}
      </h2>
      <p class="text-xs text-slate-500 mt-1">Theo danh mục 34 Tỉnh/Thành phố và 3.321 Phường/Xã/Đặc khu (không còn cấp Quận/Huyện)</p>
    </div>

    <!-- Công cụ chuyển đổi nhanh địa chỉ cũ trước sáp nhập -->
    <div class="mt-4 rounded-xl border border-orange-200/80 bg-orange-50/50 p-3">
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-bold text-orange-800"><i class="fa-solid fa-wand-magic-sparkles mr-1.5 text-orange-500"></i>Bạn chỉ nhớ địa chỉ cũ (63 tỉnh / có Quận - Huyện)?</span>
        <button type="button" class="text-xs font-bold text-orange-600 hover:underline" data-act="addr-toggle-legacy" data-ctx="modal" aria-expanded="${M.legacyOpen ? 'true' : 'false'}">
          ${M.legacyOpen ? 'Thu gọn' : 'Chuyển đổi tự động'}
        </button>
      </div>
      ${M.legacyOpen ? `
      <div class="mt-2.5 flex gap-2">
        <input id="af-legacy-inp" type="text" class="inp !py-2 !text-sm flex-1" value="${esc(M.legacyInput)}"
               placeholder="VD: 25 Lê Lợi, P. Bến Nghé, Q.1, TP.HCM">
        <button type="button" class="btn-outline !py-2 !px-3 !text-xs shrink-0" data-act="addr-run-legacy" data-ctx="modal">
          <i class="fa-solid fa-bolt text-orange-500"></i> Tra cứu mới
        </button>
      </div>` : ''}
      <p id="af-legacy-note" class="text-xs text-emerald-700 font-medium mt-1.5 ${M.legacyNote ? '' : 'hidden'}"><i class="fa-solid fa-circle-check mr-1"></i><span>${esc(M.legacyNote)}</span></p>
      <div id="af-candidates" class="mt-2 flex flex-wrap gap-1.5 ${M.candidates?.length ? '' : 'hidden'}">
        ${(M.candidates || []).map(c => `<button type="button" class="chip !text-xs" data-act="addr-pick-candidate" data-ctx="modal" data-code="${esc(c.code)}">${esc(c.name)}</button>`).join('')}
      </div>
    </div>

    <div class="mt-4 grid sm:grid-cols-2 gap-x-4 gap-y-2">
      <div>
        <label class="lbl" for="af-name">Họ và tên người nhận *</label>
        <input id="af-name" name="name" type="text" class="inp" value="${esc(M.name)}"
               autocomplete="name" required placeholder="Nguyễn Văn A" aria-describedby="err-modal-name">
        <p id="err-modal-name" class="field-err" data-af-err="name"></p>
      </div>
      <div>
        <label class="lbl" for="af-phone">Số điện thoại *</label>
        <input id="af-phone" name="phone" type="tel" inputmode="numeric" maxlength="10" class="inp" value="${esc(M.phone)}"
               autocomplete="tel" required placeholder="0912345678" aria-describedby="err-modal-phone">
        <p id="err-modal-phone" class="field-err" data-af-err="phone"></p>
      </div>

      <div class="sm:col-span-2">
        <label id="lbl-modal-region" class="lbl">Tỉnh/Thành phố, Phường/Xã/Đặc khu *</label>
        ${renderRegionPickerHTML('modal', { labelId: 'lbl-modal-region', errId: 'err-modal-region' })}
        <p id="err-modal-region" class="field-err" data-af-err="region"></p>
      </div>

      <div class="sm:col-span-2">
        <label class="lbl" for="af-street">Địa chỉ cụ thể (Số nhà, tên đường, tòa nhà, thôn/ấp) *</label>
        <input id="af-street" name="street" type="text" class="inp" value="${esc(M.street)}"
               autocomplete="address-line1" required placeholder="VD: Số 25 đường Lê Lợi, Tòa nhà A..."
               aria-describedby="err-modal-street">
        <p id="err-modal-street" class="field-err" data-af-err="street"></p>
      </div>
    </div>

    <div id="af-preview" class="mt-1 rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 text-xs text-slate-600 flex items-center justify-between gap-2 flex-wrap ${preview ? '' : 'hidden'}">
      <div class="min-w-0">
        <span class="font-semibold text-slate-500"><i class="fa-solid fa-location-dot text-orange-500 mr-1"></i>Địa chỉ hiển thị trên đơn:</span>
        <span id="af-preview-text" class="font-bold text-slate-900 ml-1">${esc(preview)}</span>
      </div>
      <button type="button" class="text-xs font-bold text-orange-600 hover:underline shrink-0" data-act="addr-locate-map" data-ctx="modal">
        <i class="fa-solid fa-location-crosshairs mr-1"></i>Định vị bản đồ
      </button>
    </div>

    <!-- Khung bản đồ xác nhận vị trí giao hàng trước khi lưu (Hoàng Sa & Trường Sa là của Việt Nam) -->
    <div id="af-map-section" class="mt-3 rounded-2xl border border-orange-200 bg-orange-50/30 overflow-hidden ${M.mapShown || M.mapLoading ? '' : 'hidden'}">
      <div class="px-3.5 py-2.5 bg-white border-b border-slate-100 flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-2 text-xs">
          <span id="af-map-status" class="font-bold text-emerald-700 flex items-center gap-1.5">
            ${M.mapLoading
              ? '<i class="fa-solid fa-circle-notch fa-spin text-orange-500"></i>Đang tìm vị trí địa chỉ trên bản đồ...'
              : '<i class="fa-solid fa-circle-check text-emerald-500"></i>Kiểm tra ghim đỏ xem đã đúng địa chỉ nhận hàng chưa'}
          </span>
        </div>
        <div class="flex items-center gap-1.5 flex-wrap">
          <button type="button" class="px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-orange-50 hover:border-orange-300 text-[11px] font-bold text-slate-700" data-act="addr-map-fly" data-target="pin" title="Quay về vị trí giao hàng">
            <i class="fa-solid fa-location-dot text-orange-500 mr-0.5"></i>Vị trí nhận
          </button>
          <button type="button" class="px-2 py-1 rounded-lg border ${M.mapMode !== 'satellite' ? 'border-orange-400 bg-orange-50 text-orange-700' : 'border-slate-200 bg-white text-slate-600'} hover:border-orange-300 text-[11px] font-bold" data-act="addr-map-setmode" data-mode="street" aria-pressed="${M.mapMode !== 'satellite' ? 'true' : 'false'}">
            <i class="fa-solid fa-road mr-0.5"></i>Đường phố
          </button>
          <button type="button" class="px-2 py-1 rounded-lg border ${M.mapMode === 'satellite' ? 'border-orange-400 bg-orange-50 text-orange-700' : 'border-slate-200 bg-white text-slate-600'} hover:border-orange-300 text-[11px] font-bold" data-act="addr-map-setmode" data-mode="satellite" aria-pressed="${M.mapMode === 'satellite' ? 'true' : 'false'}">
            <i class="fa-solid fa-satellite text-sky-600 mr-0.5"></i>Vệ tinh HD 2026
          </button>
          <button type="button" class="px-2 py-1 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-[11px] font-bold text-red-700" data-act="addr-map-fly" data-target="hoangsa" title="Xem Đặc khu Hoàng Sa (TP. Đà Nẵng - Việt Nam)">
            ★ Hoàng Sa
          </button>
          <button type="button" class="px-2 py-1 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-[11px] font-bold text-red-700" data-act="addr-map-fly" data-target="truongsa" title="Xem Đặc khu Trường Sa (Tỉnh Khánh Hòa - Việt Nam)">
            ★ Trường Sa
          </button>
        </div>
      </div>
      <div id="af-map-canvas" class="w-full h-56 sm:h-64 bg-slate-100 relative z-10"></div>
      <div class="px-3.5 py-2 bg-white border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap text-[11px] text-slate-500">
        <span id="af-map-coords">${M.mapLat != null ? `Tọa độ ghim: ${Number(M.mapLat).toFixed(5)}, ${Number(M.mapLng).toFixed(5)}${M.pinAdjusted ? ' (đã chỉnh tay)' : ''}` : 'Kéo ghim đỏ hoặc chạm vào bản đồ để chỉnh vị trí chính xác'}</span>
        <span class="font-semibold text-red-600"><i class="fa-solid fa-shield-heart mr-1"></i>Dữ liệu Vệ tinh 2026 · Hoàng Sa, Trường Sa là của Việt Nam</span>
      </div>
    </div>

    <div class="mt-4 flex flex-wrap items-center justify-between gap-4">
      <fieldset class="flex items-center gap-2.5">
        <legend class="text-sm font-semibold text-slate-700 float-left mr-2 py-1">Loại địa chỉ:</legend>
        <label class="addr-type-radio">
          <input type="radio" name="afType" value="home" class="addr-sr-only" ${M.type !== 'office' ? 'checked' : ''}>
          <span><i class="fa-solid fa-house mr-1"></i>Nhà riêng</span>
        </label>
        <label class="addr-type-radio">
          <input type="radio" name="afType" value="office" class="addr-sr-only" ${M.type === 'office' ? 'checked' : ''}>
          <span><i class="fa-solid fa-building mr-1"></i>Văn phòng</span>
        </label>
      </fieldset>

      <label class="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer select-none">
        <input id="af-default" type="checkbox" class="accent-orange-500 w-4 h-4 rounded"
               ${M.isDefault ? 'checked' : ''} ${M.lockDefault ? 'disabled' : ''}>
        <span>Đặt làm địa chỉ mặc định</span>
      </label>
    </div>

    <div class="mt-5 pt-4 border-t border-slate-100 flex justify-end gap-3">
      <button type="button" class="btn-outline" data-act="close-modal">Trở lại</button>
      <button type="submit" id="af-submit-btn" class="btn-primary">
        ${M.mapShown
          ? '<i class="fa-solid fa-check-double"></i> Đúng vị trí · Lưu địa chỉ giao hàng'
          : '<i class="fa-solid fa-map-location-dot"></i> Xem bản đồ &amp; Xác nhận địa chỉ'}
      </button>
    </div>
  </form>`;

  if (M.mapShown && M.mapLat != null && M.mapLng != null) {
    setTimeout(() => {
      renderOrUpdateAddressMap('af-map-canvas', {
        lat: M.mapLat, lng: M.mapLng, zoom: M.mapZoom || 17, label: preview, mode: M.mapMode,
        onPinMoved: onModalPinMoved
      });
    }, 40);
  }
}

function syncModalSubmitBtnLabel() {
  const btn = $('#af-submit-btn');
  if (!btn) return;
  const M = state.addrModal;
  if (M.mapLoading) {
    btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Đang trỏ bản đồ...';
  } else if (M.mapShown) {
    btn.innerHTML = '<i class="fa-solid fa-check-double"></i> Đúng vị trí · Lưu địa chỉ giao hàng';
  } else {
    btn.innerHTML = '<i class="fa-solid fa-map-location-dot"></i> Xem bản đồ &amp; Xác nhận địa chỉ';
  }
}

function onModalPinMoved(lat, lng) {
  const M = state.addrModal;
  M.mapLat = lat;
  M.mapLng = lng;
  M.pinAdjusted = true;
  const coordsEl = $('#af-map-coords');
  if (coordsEl) coordsEl.textContent = `Tọa độ ghim đã chỉnh: ${lat.toFixed(5)}, ${lng.toFixed(5)} (kéo ghim nếu cần chỉnh lại)`;
}

let mapLocateSeq = 0;
let mapDebounceTimer = null;

function scheduleModalMapLocate() {
  clearTimeout(mapDebounceTimer);
  const M = state.addrModal;
  const st = ($('#af-street')?.value || '').trim();
  const sig = `${M.provinceCode}|${M.wardCode}|${vnNorm(st)}`;
  if (M.mapSignature && M.mapSignature !== sig) {
    M.mapShown = false;
    syncModalSubmitBtnLabel();
  }
  if (!M.provinceCode || !M.wardCode || st.length < 2) return;
  mapDebounceTimer = setTimeout(() => {
    locateAddressOnMap('modal', false).catch(() => {});
  }, 650);
}

async function locateAddressOnMap(ctxKey = 'modal', scrollToMap = false) {
  clearTimeout(mapDebounceTimer);
  const M = state.addrModal;
  if (ctxKey !== 'modal') return false;
  const streetVal = ($('#af-street')?.value || M.street || '').trim();
  if (!M.provinceCode || !M.wardCode || streetVal.length < 2) return false;
  M.street = streetVal;
  const sig = `${M.provinceCode}|${M.wardCode}|${vnNorm(streetVal)}`;
  if (M.mapShown && M.mapSignature === sig && M.mapLat != null) {
    if (scrollToMap) $('#af-map-section')?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest' });
    return true;
  }

  const ticket = ++mapLocateSeq;
  M.mapLoading = true;
  const sec = $('#af-map-section'), statusEl = $('#af-map-status');
  if (sec) sec.classList.remove('hidden');
  if (statusEl) statusEl.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin text-orange-500"></i>Đang tìm vị trí địa chỉ trên bản đồ...';
  syncModalSubmitBtnLabel();

  try {
    const res = await apiRequest('/addresses/geocode', 'POST', {
      provinceCode: M.provinceCode,
      wardCode: M.wardCode,
      street: streetVal
    });
    if (ticket !== mapLocateSeq || !$('#af-map-canvas')) return false;
    M.mapLoading = false;
    M.mapShown = true;
    M.mapLat = res.lat;
    M.mapLng = res.lng;
    M.mapZoom = res.zoom || 17;
    M.mapAccuracy = res.accuracy || 'street';
    M.mapSignature = sig;
    M.pinAdjusted = false;

    if (statusEl) {
      statusEl.innerHTML = res.accuracy === 'province'
        ? '<i class="fa-solid fa-arrows-up-down-left-right text-amber-500"></i>Hãy kéo ghim đỏ tới đúng vị trí nhà/ngõ của bạn rồi bấm Lưu'
        : '<i class="fa-solid fa-circle-check text-emerald-500"></i>Đã trỏ đúng vào địa chỉ! Hãy xem bản đồ rồi bấm Lưu địa chỉ giao hàng';
    }
    const coordsEl = $('#af-map-coords');
    if (coordsEl) coordsEl.textContent = `Tọa độ ghim: ${Number(res.lat).toFixed(5)}, ${Number(res.lng).toFixed(5)} · Kéo ghim đỏ để tinh chỉnh nếu cần`;
    syncModalSubmitBtnLabel();

    renderOrUpdateAddressMap('af-map-canvas', {
      lat: M.mapLat,
      lng: M.mapLng,
      zoom: M.mapZoom,
      label: res.canonical || streetVal,
      mode: M.mapMode,
      onPinMoved: onModalPinMoved
    });
    if (scrollToMap) {
      $('#af-map-section')?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest' });
    }
    return true;
  } catch (err) {
    M.mapLoading = false;
    syncModalSubmitBtnLabel();
    if (statusEl) statusEl.innerHTML = `<i class="fa-solid fa-circle-exclamation text-red-500"></i>${esc(err.message || 'Không tải được bản đồ.')}`;
    return false;
  }
}

function setAddressMapMode(nextMode) {
  const M = state.addrModal;
  if (nextMode !== 'street' && nextMode !== 'satellite') return;
  M.mapMode = nextMode;
  $$('#af-map-section [data-act="addr-map-setmode"]').forEach(btn => {
    const on = btn.dataset.mode === nextMode;
    btn.setAttribute('aria-pressed', String(on));
    btn.classList.toggle('border-orange-400', on);
    btn.classList.toggle('bg-orange-50', on);
    btn.classList.toggle('text-orange-700', on);
    btn.classList.toggle('border-slate-200', !on);
    btn.classList.toggle('bg-white', !on);
    btn.classList.toggle('text-slate-600', !on);
  });
  if (M.mapShown && M.mapLat != null) {
    const prov = getProvinceByCode(M.provinceCode);
    const ward = prov ? getWardByCode(prov.code, M.wardCode) : null;
    const preview = prov && ward && M.street.trim() ? formatFullAddress({ street: M.street, wardName: ward.name, provinceName: prov.name }) : M.street;
    renderOrUpdateAddressMap('af-map-canvas', {
      lat: M.mapLat, lng: M.mapLng, zoom: M.mapZoom || 18, label: preview, mode: M.mapMode,
      onPinMoved: onModalPinMoved
    });
  }
}

function updateAddressModalPreview() {
  const box = $('#af-preview'), txt = $('#af-preview-text'), streetEl = $('#af-street');
  if (!box || !txt || !streetEl) return;
  const M = state.addrModal;
  M.street = streetEl.value;
  const prov = getProvinceByCode(M.provinceCode);
  const ward = prov ? getWardByCode(prov.code, M.wardCode) : null;
  const st = streetEl.value.trim();
  if (prov && ward && st) {
    txt.textContent = formatFullAddress({ street: st, wardName: ward.name, provinceName: prov.name });
    box.classList.remove('hidden');
  } else {
    box.classList.add('hidden');
  }
}

function setAfErr(field, msg) {
  const errEl = $(`[data-af-err="${field}"]`);
  if (errEl) errEl.textContent = msg || '';
  const map = { name: '#af-name', phone: '#af-phone', region: '#region-btn-modal', street: '#af-street' };
  const ctrl = $(map[field]);
  if (ctrl) {
    ctrl.classList.toggle('is-invalid', !!msg);
    ctrl.setAttribute('aria-invalid', msg ? 'true' : 'false');
  }
}

function validateAfField(field) {
  const M = state.addrModal;
  let msg = '';
  if (field === 'name') {
    const v = ($('#af-name')?.value || '').trim();
    msg = v.split(/\s+/).filter(Boolean).length >= 2 ? '' : 'Vui lòng nhập họ và tên đầy đủ (tối thiểu 2 từ).';
  } else if (field === 'phone') {
    const v = ($('#af-phone')?.value || '').trim();
    msg = /^0\d{9}$/.test(v) ? '' : 'Số điện thoại phải gồm 10 chữ số và bắt đầu bằng số 0.';
  } else if (field === 'region') {
    if (!M.provinceCode) msg = 'Vui lòng chọn Tỉnh/Thành phố.';
    else if (!M.wardCode) msg = 'Vui lòng chọn Phường/Xã/Đặc khu.';
  } else if (field === 'street') {
    const v = ($('#af-street')?.value || '').trim();
    if (v.length < 2) msg = 'Vui lòng nhập số nhà, tên đường hoặc thôn/ấp cụ thể.';
    else {
      const check = inspectAddress('', { provinceCode: M.provinceCode || '79', wardCode: M.wardCode || '26740', street: v });
      if (!check.valid2Tier) msg = 'Không nhập cấp Quận/Huyện cũ vào ô địa chỉ cụ thể.';
    }
  }
  setAfErr(field, msg);
  return !msg;
}

async function submitAddressModalForm() {
  const M = state.addrModal;
  const fields = ['name', 'phone', 'region', 'street'];
  const results = fields.map(validateAfField);
  if (results.includes(false)) {
    const first = fields[results.indexOf(false)];
    const map = { name: '#af-name', phone: '#af-phone', region: '#region-btn-modal', street: '#af-street' };
    $(map[first])?.focus();
    return;
  }
  const currentSig = `${M.provinceCode}|${M.wardCode}|${vnNorm($('#af-street').value.trim())}`;
  // Bước 1: Nếu chưa hiện bản đồ cho địa chỉ vừa nhập -> hiện bản đồ trỏ đúng vào địa chỉ để người dùng kiểm tra trước khi lưu
  if (!M.mapShown || M.mapSignature !== currentSig) {
    await locateAddressOnMap('modal', true);
    toast('Hãy kiểm tra vị trí ghim trên bản đồ rồi bấm "Đúng vị trí · Lưu địa chỉ giao hàng".', 'info');
    return;
  }
  const payload = {
    name: $('#af-name').value.trim().replace(/\s+/g, ' '),
    phone: $('#af-phone').value.trim(),
    provinceCode: M.provinceCode,
    wardCode: M.wardCode,
    street: $('#af-street').value.trim(),
    type: ($('input[name="afType"]:checked') || {}).value === 'office' ? 'office' : 'home',
    isDefault: $('#af-default').checked || M.lockDefault
  };
  const res = await apiMutation(
    '/addresses' + (M.editingId ? '/' + encodeURIComponent(M.editingId) : ''),
    M.editingId ? 'PUT' : 'POST',
    payload
  );
  if (res?.address?.id) {
    state.selectedAddressId = res.address.id;
    state.addrBookModal.pickedId = res.address.id;
  }
  closeModal('modal-address-form');
  if (modalStack.includes('modal-address-book')) renderAddressBookModal();
  if (state.view === 'cart') renderCart();
  else if (state.view === 'account') renderAccount();
  toast(M.editingId ? 'Đã cập nhật địa chỉ giao hàng.' : 'Đã thêm địa chỉ giao hàng mới.', 'success');
}

async function runLegacyConvert(ctxKey) {
  const inp = ctxKey === 'modal' ? $('#af-legacy-inp') : $('#inline-legacy-inp');
  const raw = (inp?.value || '').trim();
  if (raw.length < 3) {
    toast('Vui lòng nhập địa chỉ cũ cần tra cứu.', 'error');
    inp?.focus();
    return;
  }
  const res = await apiRequest('/addresses/resolve-legacy', 'POST', { address: raw });
  const ctx = getPickerCtx(ctxKey);
  if (res.valid2Tier && res.parsed) {
    ctx.provinceCode = res.parsed.provinceCode;
    ctx.wardCode = res.parsed.wardCode;
    ctx.street = res.parsed.street;
    if (ctxKey === 'modal') {
      $('#af-street').value = ctx.street;
      ctx.legacyNote = `Địa chỉ đã đúng chuẩn 2 cấp: ${res.parsed.wardName}, ${res.parsed.provinceName}.`;
      ctx.candidates = [];
      renderAddressFormModal();
    } else {
      $('#f-street').value = ctx.street;
      rerenderRegionPicker('inline');
    }
    toast('Đã điền địa chỉ theo chuẩn 2 cấp.', 'success');
    return;
  }

  if (res.suggested && res.suggested.provinceCode) {
    ctx.provinceCode = res.suggested.provinceCode;
    ctx.wardCode = res.suggested.wardCode || '';
    if (res.suggested.street) ctx.street = res.suggested.street;
    ctx.candidates = res.candidates || [];
    ctx.pickerOpen = !ctx.wardCode;
    ctx.pickerTab = 'ward';
    ctx.pickerQ = '';

    if (ctxKey === 'modal') {
      ctx.name = $('#af-name')?.value || ctx.name;
      ctx.phone = $('#af-phone')?.value || ctx.phone;
      ctx.legacyInput = raw;
      ctx.legacyNote = res.suggested.wardName
        ? `Đã chuyển "${res.suggested.matchedFrom}" → ${res.suggested.wardName}, ${res.suggested.provinceName}.`
        : `Đã xác định ${res.suggested.provinceName} (từ "${res.suggested.matchedFrom}"). Hãy chọn Phường/Xã mới bên dưới.`;
      renderAddressFormModal();
    } else {
      if ($('#f-street') && ctx.street) $('#f-street').value = ctx.street;
      rerenderRegionPicker('inline');
    }
    toast(res.suggested.wardName ? 'Đã tự động chuyển sang địa chỉ sau sáp nhập!' : 'Đã chọn Tỉnh/Thành mới, vui lòng chọn Phường/Xã.', 'success');
  } else {
    toast('Chưa nhận diện tự động được địa chỉ này. Vui lòng chọn Tỉnh/Thành và Phường/Xã từ danh sách.', 'info');
  }
}

async function applySuggestedSavedAddress(id) {
  const a = getUserAddress(id);
  if (!a || !a.suggested || !a.suggested.provinceCode || !a.suggested.wardCode) {
    openAddressFormModal(id, true);
    return;
  }
  const res = await apiMutation('/addresses/' + encodeURIComponent(a.id), 'PUT', {
    name: a.name,
    phone: a.phone,
    provinceCode: a.suggested.provinceCode,
    wardCode: a.suggested.wardCode,
    street: a.suggested.street || a.street,
    type: a.type,
    isDefault: a.isDefault
  });
  if (res?.address?.id) state.selectedAddressId = res.address.id;
  if (state.view === 'cart') renderCart();
  else if (state.view === 'account') renderAccount();
  toast('Đã chuẩn hóa sang địa chỉ hành chính mới!', 'success');
}

function syncInlineCheckoutAddress() {
  const streetEl = $('#f-street');
  const fullEl = $('#f-address');
  if (!fullEl || !streetEl) return;
  const ctx = state.inlineAddress;
  ctx.street = streetEl.value;
  const prov = getProvinceByCode(ctx.provinceCode);
  const ward = prov ? getWardByCode(prov.code, ctx.wardCode) : null;
  const st = streetEl.value.trim();
  if (prov && ward && st) {
    fullEl.value = formatFullAddress({ street: st, wardName: ward.name, provinceName: prov.name });
  } else if (!prov && !ward && st) {
    fullEl.value = st;
  }
  const prevBox = $('#inline-addr-preview'), prevTxt = $('#inline-addr-preview-text');
  if (prevBox && prevTxt) {
    if (prov && ward && st) {
      prevTxt.textContent = fullEl.value;
      prevBox.classList.remove('hidden');
    } else {
      prevBox.classList.add('hidden');
    }
  }
}
