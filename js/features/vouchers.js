'use strict';
/* vouchers.js
   - Hiển thị động toàn bộ Voucher công khai chưa sử dụng ở mục "Mã ưu đãi dành cho bạn" (Trang chủ) & gợi ý Giỏ hàng
   - Tab "Kho Voucher" trong Quản trị Admin (tạo/sửa/bật tắt/xóa Voucher Công khai & Voucher Bí mật, sao chép mã nhanh)
   - Nút sao chép chuẩn Invoker Commands (command="--copy" + commandfor) kèm fallback trình duyệt */

const copyFeedbackTimers = new WeakMap();
let lastCopyLiveMessage = '';

function legacyClipboardWrite(textVal) {
  const prev = document.activeElement;
  const ta = Object.assign(document.createElement('textarea'), { value: textVal });
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(ta);
  ta.select();
  try {
    return document.execCommand('copy');
  } finally {
    ta.remove();
    prev?.focus?.({ preventScroll: true });
  }
}

function reportCopyStatus(button, ok, codeText) {
  const tip = button.nextElementSibling;
  clearTimeout(copyFeedbackTimers.get(button));
  button.removeAttribute('data-copied');
  button.removeAttribute('data-failed');
  let msg = ok ? 'Đã chép mã' : 'Không chép được';
  if (msg === lastCopyLiveMessage) msg += '\u00A0';
  lastCopyLiveMessage = msg;
  if (tip) tip.textContent = '';
  void button.offsetWidth;
  button.setAttribute(ok ? 'data-copied' : 'data-failed', '');
  if (tip) requestAnimationFrame(() => { tip.textContent = msg; });
  if (ok && codeText) toast(`Đã sao chép mã ưu đãi ${codeText}`, 'success');
  copyFeedbackTimers.set(button, setTimeout(() => {
    button.removeAttribute('data-copied');
    button.removeAttribute('data-failed');
    if (tip) tip.textContent = '';
  }, 2000));
}

async function performCopyCommand(button, target) {
  if (!button || !target) return;
  const textVal = target.matches('input, textarea') ? target.value.trim() : target.innerText.trim();
  if (!textVal) return;
  try {
    await navigator.clipboard.writeText(textVal);
    reportCopyStatus(button, true, textVal);
  } catch {
    const ok = legacyClipboardWrite(textVal);
    reportCopyStatus(button, ok, textVal);
  }
}

function bindCopyCommandEvents() {
  if ('CommandEvent' in window) {
    document.addEventListener('command', ev => {
      if (ev.command === '--copy') performCopyCommand(ev.source, ev.target);
    }, true);
  } else {
    document.addEventListener('click', ev => {
      if (ev.defaultPrevented) return;
      const btn = ev.target.closest('button[command="--copy"]');
      if (!btn) return;
      const target = document.getElementById(btn.getAttribute('commandfor'));
      if (target) performCopyCommand(btn, target);
    });
  }
}

function copyVoucherBtnHTML(targetId, code, { dark = false, label = 'Sao chép' } = {}) {
  return `<span class="vcopy-wrap">
    <button type="button" class="vcopy-btn ${dark ? 'is-dark' : ''}" command="--copy" commandfor="${esc(targetId)}"${label ? '' : ` aria-label="Sao chép mã ${esc(code)}"`}>
      <i class="fa-regular fa-copy icon-copy" aria-hidden="true"></i>
      <i class="fa-solid fa-check icon-check" aria-hidden="true"></i>
      ${label ? `<span>${esc(label)}<span class="sr-only"> ${esc(code)}</span></span>` : ''}
    </button>
    <span class="vcopy-tip" role="status"></span>
  </span>`;
}

function voucherDiscountBadgeText(c) {
  if (c.type === 'ship') return 'FREESHIP';
  if (c.type === 'percent') return `GIẢM ${c.value}%`;
  return `GIẢM ${compactVnd(c.value).toUpperCase()}`;
}

function publicCouponEntries() {
  return Object.entries(COUPONS).filter(([, c]) => c && !c.secretApplied);
}

/* =====================================================================
   MỤC "MÃ ƯU ĐÃI DÀNH CHO BẠN" Ở TRANG CHỦ (CHỈ HIỆN VOUCHER CÔNG KHAI CHƯA DÙNG)
   ===================================================================== */
function renderHomeCoupons() {
  const box = $('#homeCoupons');
  if (!box) return;
  const entries = publicCouponEntries();
  if (!entries.length) {
    box.innerHTML = `
      <div class="sm:col-span-2 lg:col-span-3 glass rounded-2xl p-6 text-center text-slate-300 text-sm">
        <i class="fa-solid fa-ticket-simple text-orange-400 text-xl mb-1.5 block" aria-hidden="true"></i>
        ${state.user
          ? 'Tài khoản của bạn đã sử dụng hết các voucher công khai hiện có. Nếu có mã ưu đãi bí mật, bạn vẫn có thể nhập trực tiếp tại bước Thanh toán!'
          : 'Hiện chưa có mã ưu đãi công khai nào đang mở.'}
      </div>`;
    return;
  }

  box.innerHTML = entries.map(([code, c], idx) => {
    const codeId = `home-vcode-${idx}-${code.replace(/[^A-Z0-9_-]/gi, '')}`;
    const minTxt = c.min > 0 ? `Đơn tối thiểu ${vnd(c.min)}` : 'Áp dụng mọi đơn hàng';
    return `
    <div class="glass rounded-2xl p-4 flex flex-col justify-between gap-3 border border-white/15 hover:border-orange-400/60 transition">
      <div>
        <div class="flex items-center justify-between gap-2">
          <span class="px-2.5 py-0.5 rounded-full bg-grad text-white text-[11px] font-extrabold tracking-wide">${esc(voucherDiscountBadgeText(c))}</span>
          ${copyVoucherBtnHTML(codeId, code, { dark: true, label: 'Chép mã' })}
        </div>
        <div class="mt-2.5 flex items-baseline gap-2">
          <code id="${esc(codeId)}" class="text-xl font-black text-orange-300 font-mono tracking-wider">${esc(code)}</code>
        </div>
        <p class="text-xs sm:text-sm text-slate-200 font-medium mt-1">${esc(c.label)}</p>
      </div>
      <div class="pt-2.5 border-t border-white/10 flex items-center justify-between gap-2 text-xs">
        <span class="text-slate-400">${esc(minTxt)}</span>
        ${can('cart.use') ? `<button type="button" class="font-bold text-orange-300 hover:text-white transition" data-act="voucher-apply-now" data-code="${esc(code)}">Dùng ngay <i class="fa-solid fa-arrow-right ml-0.5" aria-hidden="true"></i></button>` : ''}
      </div>
    </div>`;
  }).join('');
}

/* =====================================================================
   TAB "KHO VOUCHER" TRONG QUẢN TRỊ ADMIN
   ===================================================================== */
function adminVouchersHTML() {
  const all = state.adminVouchers || [];
  const f = state.admin.voucherFilter || 'all';
  const q = norm(state.admin.voucherQ || '');

  const pubCount = all.filter(v => v.isPublic).length;
  const secCount = all.filter(v => !v.isPublic).length;
  const activeCount = all.filter(v => v.isActive).length;
  const totalUsed = all.reduce((s, v) => s + (v.usedCount || 0), 0);

  const list = all.filter(v => {
    if (f === 'public' && !v.isPublic) return false;
    if (f === 'secret' && v.isPublic) return false;
    if (f === 'active' && !v.isActive) return false;
    if (f === 'paused' && v.isActive) return false;
    if (q && !norm(v.code + ' ' + v.label).includes(q)) return false;
    return true;
  });

  const filters = [
    ['all', `Tất cả (${all.length})`],
    ['public', `Công khai (${pubCount})`],
    ['secret', `Bí mật (${secCount})`],
    ['active', `Đang bật (${activeCount})`],
    ['paused', `Tạm ngưng (${all.length - activeCount})`]
  ];

  return `
  <div class="space-y-5">
    <div class="grid grid-cols-2 xl:grid-cols-4 gap-3.5">
      <div class="bg-white rounded-2xl shadow-card p-4 flex items-center gap-3.5">
        <span class="w-12 h-12 rounded-2xl bg-orange-100 text-orange-600 grid place-items-center text-xl shrink-0"><i class="fa-solid fa-ticket" aria-hidden="true"></i></span>
        <div><div class="text-xs font-semibold text-slate-500">Tổng kho Voucher</div><div class="text-2xl font-black text-slate-900">${all.length}</div><div class="text-[11px] text-slate-400">${activeCount} mã đang mở</div></div>
      </div>
      <div class="bg-white rounded-2xl shadow-card p-4 flex items-center gap-3.5">
        <span class="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-600 grid place-items-center text-xl shrink-0"><i class="fa-solid fa-earth-asia" aria-hidden="true"></i></span>
        <div><div class="text-xs font-semibold text-slate-500">Voucher Công khai</div><div class="text-2xl font-black text-emerald-700">${pubCount}</div><div class="text-[11px] text-slate-400">Hiện ở Mã ưu đãi Trang chủ</div></div>
      </div>
      <div class="bg-white rounded-2xl shadow-card p-4 flex items-center gap-3.5">
        <span class="w-12 h-12 rounded-2xl bg-violet-100 text-violet-700 grid place-items-center text-xl shrink-0"><i class="fa-solid fa-user-secret" aria-hidden="true"></i></span>
        <div><div class="text-xs font-semibold text-slate-500">Voucher Bí mật</div><div class="text-2xl font-black text-violet-700">${secCount}</div><div class="text-[11px] text-slate-400">Chỉ gửi mã riêng cho khách</div></div>
      </div>
      <div class="bg-white rounded-2xl shadow-card p-4 flex items-center gap-3.5">
        <span class="w-12 h-12 rounded-2xl bg-sky-100 text-sky-700 grid place-items-center text-xl shrink-0"><i class="fa-solid fa-users-viewfinder" aria-hidden="true"></i></span>
        <div><div class="text-xs font-semibold text-slate-500">Lượt đã sử dụng</div><div class="text-2xl font-black text-sky-700">${totalUsed}</div><div class="text-[11px] text-slate-400">Tối đa 1 lần / tài khoản</div></div>
      </div>
    </div>

    <div class="bg-white rounded-2xl shadow-card">
      <div class="p-5 border-b border-slate-100 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="font-extrabold text-lg">Quản lý Kho Voucher</h2>
            <p class="text-xs text-slate-500">Mỗi tài khoản sau khi đặt hàng bằng voucher nào thì voucher đó sẽ tự biến mất khỏi kho của họ (tài khoản khác vẫn dùng được).</p>
          </div>
          <button type="button" class="btn-primary !py-2" data-act="adm-voucher-add"><i class="fa-solid fa-plus" aria-hidden="true"></i> Tạo Voucher mới</button>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap gap-2">
            ${filters.map(([id, label]) => `<button type="button" class="pill !py-1.5 !text-xs sm:!text-[13px] ${f === id ? 'on' : ''}" data-act="adm-voucher-filter" data-filter="${id}">${label}</button>`).join('')}
          </div>
          <div class="relative w-full sm:w-60">
            <i class="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm" aria-hidden="true"></i>
            <input id="admVoucherQ" type="search" class="inp !pl-9 !py-2 !text-sm" placeholder="Tìm mã hoặc tên ưu đãi..." value="${esc(state.admin.voucherQ || '')}">
          </div>
        </div>
      </div>

      <div class="overflow-x-auto">
        <table class="tbl">
          <thead>
            <tr>
              <th>Mã Voucher</th>
              <th>Chế độ hiển thị</th>
              <th>Ưu đãi &amp; Điều kiện</th>
              <th>Lượt sử dụng</th>
              <th>Trạng thái</th>
              <th class="text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            ${list.length ? list.map(v => {
              const codeId = `adm-vcode-${v.id}`;
              const expired = v.expiresAt && new Date(v.expiresAt).getTime() <= Date.now();
              const soldOut = v.usageLimit !== null && v.usedCount >= v.usageLimit;
              const benefit = v.type === 'ship'
                ? 'Miễn phí vận chuyển'
                : v.type === 'percent'
                  ? `Giảm ${v.value}%`
                  : `Giảm ${vnd(v.value)}`;
              return `<tr>
                <td class="whitespace-nowrap">
                  <div class="flex items-center gap-2">
                    <code id="${esc(codeId)}" class="font-mono font-black text-sm px-2.5 py-1 rounded-lg bg-orange-50 text-orange-700 border border-orange-200">${esc(v.code)}</code>
                    ${copyVoucherBtnHTML(codeId, v.code, { label: 'Chép' })}
                  </div>
                </td>
                <td class="whitespace-nowrap">
                  ${v.isPublic
                    ? `<span class="badge bg-emerald-100 text-emerald-700"><i class="fa-solid fa-earth-asia" aria-hidden="true"></i>Công khai</span><div class="text-[11px] text-slate-400 mt-0.5">Hiện ở Trang chủ &amp; Giỏ</div>`
                    : `<span class="badge bg-violet-100 text-violet-700"><i class="fa-solid fa-key" aria-hidden="true"></i>Bí mật</span><div class="text-[11px] text-slate-400 mt-0.5">Chỉ nhập mã mới áp được</div>`}
                </td>
                <td>
                  <div class="font-bold text-slate-900">${esc(benefit)} <span class="font-normal text-xs text-slate-500">· ${v.min > 0 ? 'Đơn từ ' + vnd(v.min) : 'Mọi đơn'}</span></div>
                  <div class="text-xs text-slate-500 line-clamp-1">${esc(v.label)}</div>
                  ${v.expiresAt ? `<div class="text-[11px] ${expired ? 'text-red-600 font-semibold' : 'text-slate-400'}">HSD: ${fmtDate(v.expiresAt)}</div>` : ''}
                </td>
                <td class="whitespace-nowrap">
                  <div class="font-bold text-slate-800">${v.usedCount}${v.usageLimit !== null ? ' / ' + v.usageLimit : ''} <span class="text-xs font-normal text-slate-500">tài khoản</span></div>
                  <div class="text-[11px] text-slate-400">${v.usageLimit !== null ? (soldOut ? '<span class="text-red-600 font-semibold">Đã hết lượt</span>' : 'Có giới hạn tổng') : '1 lần / mỗi tài khoản'}</div>
                </td>
                <td class="whitespace-nowrap">
                  <span class="badge ${!v.isActive ? 'bg-slate-100 text-slate-500' : expired || soldOut ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}">
                    ${!v.isActive ? 'Tạm ngưng' : expired ? 'Hết hạn' : soldOut ? 'Hết lượt' : 'Đang hoạt động'}
                  </span>
                </td>
                <td class="text-right whitespace-nowrap">
                  <button type="button" class="w-9 h-9 rounded-lg ${v.isActive ? 'text-amber-600 hover:bg-amber-50' : 'text-emerald-600 hover:bg-emerald-50'}" data-act="adm-voucher-toggle" data-id="${esc(v.id)}" aria-label="${v.isActive ? 'Tạm ngưng' : 'Kích hoạt'} mã ${esc(v.code)}" title="${v.isActive ? 'Tạm ngưng' : 'Bật lại'}">
                    <i class="fa-solid ${v.isActive ? 'fa-pause' : 'fa-play'}" aria-hidden="true"></i>
                  </button>
                  <button type="button" class="w-9 h-9 rounded-lg text-sky-600 hover:bg-sky-50" data-act="adm-voucher-edit" data-id="${esc(v.id)}" aria-label="Sửa mã ${esc(v.code)}" title="Chỉnh sửa">
                    <i class="fa-solid fa-pen-to-square" aria-hidden="true"></i>
                  </button>
                  <button type="button" class="w-9 h-9 rounded-lg text-red-600 hover:bg-red-50" data-act="adm-voucher-del" data-id="${esc(v.id)}" aria-label="Xóa mã ${esc(v.code)}" title="Xóa khỏi kho">
                    <i class="fa-solid fa-trash" aria-hidden="true"></i>
                  </button>
                </td>
              </tr>`;
            }).join('') : `<tr><td colspan="6" class="text-center text-slate-500 py-10">Không có voucher nào phù hợp bộ lọc hiện tại.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  </div>`;
}

/* =====================================================================
   MODAL TẠO / SỬA VOUCHER (#modal-voucher)
   ===================================================================== */
function openVoucherModal(id = null) {
  const existing = id ? (state.adminVouchers || []).find(x => x.id === String(id)) : null;
  state.voucherModal = { editingId: existing ? existing.id : null };
  const v = existing || {
    code: '',
    label: '',
    type: 'percent',
    value: 10,
    min: 0,
    isPublic: true,
    usageLimit: '',
    expiresAt: '',
    isActive: true
  };
  const expLocal = v.expiresAt ? new Date(new Date(v.expiresAt).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';

  openModal('modal-voucher', `
  <form id="voucherForm" novalidate class="p-6 sm:p-7">
    <div class="flex items-center gap-3 pr-8">
      <span class="w-11 h-11 rounded-2xl bg-orange-100 text-orange-600 grid place-items-center text-xl shrink-0"><i class="fa-solid fa-ticket" aria-hidden="true"></i></span>
      <div>
        <h1 id="voucher-modal-title" class="text-xl font-black text-slate-900">${existing ? 'Chỉnh sửa Voucher' : 'Tạo Voucher mới'}</h1>
        <p class="text-xs text-slate-500">Thiết lập voucher công khai trên trang chủ hoặc mã bí mật để gửi riêng</p>
      </div>
    </div>

    <div class="mt-4 grid sm:grid-cols-2 gap-3.5">
      <div class="sm:col-span-2">
        <div class="flex items-center justify-between gap-2 mb-1">
          <label class="lbl !mb-0" for="vf-code">Mã Voucher (chữ in hoa / số) *</label>
          <button type="button" class="text-xs font-bold text-orange-600 hover:underline" data-act="vf-gen-code">
            <i class="fa-solid fa-dice mr-1" aria-hidden="true"></i>Tạo mã ngẫu nhiên
          </button>
        </div>
        <input id="vf-code" name="code" type="text" maxlength="32" class="inp uppercase font-mono font-bold tracking-wider" value="${esc(v.code)}" placeholder="VD: SUMMER20, VIPSECRET100..." autocorrect="off" autocapitalize="characters" spellcheck="false" required>
        <p class="field-err" data-verr="code"></p>
      </div>

      <fieldset class="sm:col-span-2">
        <legend class="lbl">Chế độ hiển thị *</legend>
        <div class="grid sm:grid-cols-2 gap-2.5">
          <label class="pay-opt !p-3 items-start">
            <input type="radio" name="vfVisibility" value="public" ${v.isPublic ? 'checked' : ''} class="accent-orange-500 mt-1">
            <span class="text-xs">
              <b class="text-sm text-slate-900 block"><i class="fa-solid fa-earth-asia text-emerald-600 mr-1" aria-hidden="true"></i>Voucher Công khai</b>
              <span class="text-slate-500">Hiện tự động ở mục "Mã ưu đãi dành cho bạn" và gợi ý ở Giỏ hàng cho mọi tài khoản chưa dùng.</span>
            </span>
          </label>
          <label class="pay-opt !p-3 items-start">
            <input type="radio" name="vfVisibility" value="secret" ${!v.isPublic ? 'checked' : ''} class="accent-orange-500 mt-1">
            <span class="text-xs">
              <b class="text-sm text-slate-900 block"><i class="fa-solid fa-key text-violet-600 mr-1" aria-hidden="true"></i>Voucher Bí mật</b>
              <span class="text-slate-500">Ẩn hoàn toàn trên trang khách — dùng để sao chép mã gửi tặng riêng cho khách nhập tay.</span>
            </span>
          </label>
        </div>
      </fieldset>

      <div>
        <label class="lbl" for="vf-type">Loại ưu đãi *</label>
        <select id="vf-type" name="type" class="inp" data-change="vf-type">
          <option value="percent" ${v.type === 'percent' ? 'selected' : ''}>Giảm theo phần trăm (%)</option>
          <option value="fixed" ${v.type === 'fixed' ? 'selected' : ''}>Giảm số tiền cố định (₫)</option>
          <option value="ship" ${v.type === 'ship' ? 'selected' : ''}>Miễn phí vận chuyển</option>
        </select>
      </div>

      <div id="vf-val-wrap" class="${v.type === 'ship' ? 'opacity-50' : ''}">
        <label class="lbl" id="vf-val-lbl" for="vf-val">${v.type === 'percent' ? 'Mức giảm (%) *' : v.type === 'fixed' ? 'Số tiền giảm (₫) *' : 'Mức giảm (Freeship = 0)'}</label>
        <input id="vf-val" name="value" type="number" min="0" class="inp" value="${v.type === 'ship' ? 0 : esc(v.value)}" ${v.type === 'ship' ? 'disabled' : ''}>
        <p class="field-err" data-verr="value"></p>
      </div>

      <div>
        <label class="lbl" for="vf-min">Đơn tối thiểu áp dụng (₫)</label>
        <input id="vf-min" name="min" type="number" min="0" step="1000" class="inp" value="${esc(v.min)}" placeholder="0 = mọi đơn hàng">
        <p class="field-err" data-verr="min"></p>
      </div>

      <div>
        <label class="lbl" for="vf-limit">Giới hạn tổng số tài khoản (tùy chọn)</label>
        <input id="vf-limit" name="usageLimit" type="number" min="1" class="inp" value="${v.usageLimit ?? ''}" placeholder="Để trống = không giới hạn">
        <p class="field-err" data-verr="usageLimit"></p>
      </div>

      <div class="sm:col-span-2">
        <label class="lbl" for="vf-label">Mô tả ưu đãi (để trống sẽ tự tạo)</label>
        <input id="vf-label" name="label" type="text" maxlength="255" class="inp" value="${esc(v.label)}" placeholder="VD: Giảm 50.000₫ cho đơn từ 300.000₫">
      </div>

      <div>
        <label class="lbl" for="vf-exp">Hạn sử dụng (tùy chọn)</label>
        <input id="vf-exp" name="expiresAt" type="datetime-local" class="inp !text-sm" value="${esc(expLocal)}">
        <p class="field-err" data-verr="expiresAt"></p>
      </div>

      <div class="flex items-center pt-5">
        <label class="flex items-center gap-2.5 cursor-pointer text-sm font-semibold text-slate-700">
          <input id="vf-active" type="checkbox" ${v.isActive ? 'checked' : ''} class="accent-orange-500 w-4 h-4">
          Kích hoạt cho phép sử dụng ngay
        </label>
      </div>
    </div>

    <div class="mt-6 pt-4 border-t border-slate-100 flex justify-end gap-2.5">
      <button type="button" class="btn-outline" data-act="close-modal">Hủy</button>
      <button type="submit" class="btn-primary"><i class="fa-solid fa-floppy-disk" aria-hidden="true"></i> ${existing ? 'Lưu thay đổi' : 'Thêm vào Kho Voucher'}</button>
    </div>
  </form>`);
}

function generateRandomVoucherCode() {
  const inp = $('#vf-code');
  if (!inp) return;
  const isSecret = ($('input[name="vfVisibility"]:checked')?.value === 'secret');
  const prefix = isSecret ? 'VIP' : 'APEX';
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const arr = new Uint32Array(6);
  crypto.getRandomValues(arr);
  inp.value = prefix + '-' + Array.from(arr, n => chars[n % chars.length]).join('');
  inp.focus();
}

function syncVoucherFormTypeUI() {
  const type = $('#vf-type')?.value || 'percent';
  const valInp = $('#vf-val'), valLbl = $('#vf-val-lbl'), wrap = $('#vf-val-wrap');
  if (!valInp || !valLbl || !wrap) return;
  if (type === 'ship') {
    valInp.value = '0';
    valInp.disabled = true;
    wrap.classList.add('opacity-50');
    valLbl.textContent = 'Mức giảm (Freeship = 0)';
  } else {
    valInp.disabled = false;
    wrap.classList.remove('opacity-50');
    if (type === 'percent') {
      valLbl.textContent = 'Mức giảm (%) *';
      if (!Number(valInp.value) || Number(valInp.value) > 100) valInp.value = '10';
    } else {
      valLbl.textContent = 'Số tiền giảm (₫) *';
      if (Number(valInp.value) < 1000) valInp.value = '50000';
    }
  }
}

async function submitVoucherForm() {
  $$('#voucherForm [data-verr]').forEach(el => { el.textContent = ''; });
  const id = state.voucherModal.editingId;
  const type = $('#vf-type').value;
  const expRaw = $('#vf-exp').value;
  const payload = {
    code: $('#vf-code').value.trim().toUpperCase(),
    visibility: $('input[name="vfVisibility"]:checked')?.value || 'public',
    isPublic: ($('input[name="vfVisibility"]:checked')?.value || 'public') === 'public',
    type,
    value: type === 'ship' ? 0 : Number($('#vf-val').value),
    min: $('#vf-min').value === '' ? 0 : Number($('#vf-min').value),
    usageLimit: $('#vf-limit').value.trim() === '' ? null : Number($('#vf-limit').value),
    label: $('#vf-label').value.trim(),
    expiresAt: expRaw ? new Date(expRaw).toISOString() : null,
    isActive: $('#vf-active').checked
  };
  try {
    await apiMutation('/admin/vouchers' + (id ? '/' + encodeURIComponent(id) : ''), id ? 'PUT' : 'POST', payload);
    closeModal('modal-voucher');
    toast(id ? `Đã cập nhật voucher ${payload.code}` : `Đã thêm voucher ${payload.code} vào kho!`, 'success');
    renderCurrent();
  } catch (err) {
    if (err.field) {
      const box = $(`#voucherForm [data-verr="${err.field}"]`);
      if (box) { box.textContent = err.message; return; }
    }
    throw err;
  }
}

async function toggleAdminVoucher(id) {
  const v = (state.adminVouchers || []).find(x => x.id === String(id));
  if (!v) return;
  await apiMutation('/admin/vouchers/' + encodeURIComponent(v.id), 'PUT', {
    code: v.code,
    label: v.label,
    type: v.type,
    value: v.value,
    min: v.min,
    isPublic: v.isPublic,
    usageLimit: v.usageLimit,
    expiresAt: v.expiresAt,
    isActive: !v.isActive
  });
  toast(v.isActive ? `Đã tạm ngưng mã ${v.code}` : `Đã kích hoạt lại mã ${v.code}`, 'success');
  renderAdmin();
}

async function deleteAdminVoucher(id) {
  const v = (state.adminVouchers || []).find(x => x.id === String(id));
  if (!v) return;
  const ok = await confirmDialog({
    title: 'Xóa voucher khỏi kho?',
    message: `Mã <b>${esc(v.code)}</b> sẽ bị xóa khỏi Kho Voucher (các đơn hàng đã đặt trước đó vẫn giữ nguyên thông tin giảm giá).`,
    okText: 'Xóa voucher',
    danger: true,
    icon: 'fa-trash'
  });
  if (!ok) return;
  await apiMutation('/admin/vouchers/' + encodeURIComponent(v.id), 'DELETE');
  toast(`Đã xóa voucher ${v.code}`, 'success');
  renderAdmin();
}
