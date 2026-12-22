'use strict';
/* shipper.js
   Hệ thống vận chuyển kiểu Shopee Express (SPX):
   - Thanh tiến trình 5 bước chuẩn Shopee (Chờ xác nhận -> Đang chuẩn bị hàng -> Đã bàn giao vận chuyển -> Đang giao -> Đã giao)
   - Trạm giao hàng dành riêng cho Shipper (nhận kiện, đi giao, chụp/tải ảnh xác nhận POD, đếm ngược tự hoàn tất sau 24h)
   - Bảng điều phối vận chuyển trong trang Quản trị / Nhân viên */

const SHOPEE_STEPS = [
  { status: 'Chờ xác nhận', short: 'Xác nhận đơn', icon: 'fa-file-circle-check' },
  { status: 'Đang chuẩn bị hàng', short: 'Chuẩn bị hàng', icon: 'fa-box-open' },
  { status: 'Đã bàn giao vận chuyển', short: 'Đã bàn giao VC', icon: 'fa-truck-ramp-box' },
  { status: 'Đang giao', short: 'Đang giao', icon: 'fa-truck-fast' },
  { status: 'Đã giao', short: 'Đã giao', icon: 'fa-house-circle-check' }
];

function formatRemaining24h(autoCompleteAt) {
  if (!autoCompleteAt) return '';
  const diffMs = new Date(autoCompleteAt).getTime() - Date.now();
  if (diffMs <= 0) return 'Đã đủ 24 giờ (tự động hoàn tất)';
  const totalMins = Math.ceil(diffMs / 60000);
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return h > 0 ? `Còn ${h} giờ ${m} phút` : `Còn ${m} phút`;
}

/* Thanh tiến trình 5 bước chuẩn Shopee (nhận vào object đơn hàng hoặc chuỗi trạng thái) */
function orderSteps(orderOrStatus) {
  const o = typeof orderOrStatus === 'object' && orderOrStatus ? orderOrStatus : { status: orderOrStatus };
  const status = o.status;
  if (status === 'Đã hủy') {
    return `<div class="mt-3 text-sm text-red-600 font-semibold"><i class="fa-solid fa-circle-xmark mr-1" aria-hidden="true"></i>Đơn hàng đã hủy và hoàn lại tồn kho</div>`;
  }
  if (status === 'Đang thanh toán') {
    const cd = typeof formatCountdown10m === 'function' ? formatCountdown10m(o.paymentExpiresAt) : { mmss: '10:00' };
    return `<div class="mt-3 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs sm:text-sm text-amber-900 flex flex-wrap items-center justify-between gap-2">
      <span><i class="fa-solid fa-hourglass-half text-amber-600 mr-1.5" aria-hidden="true"></i><b>Đang chờ chuyển khoản VietQR</b> — tự động xóa đơn nếu không thanh toán trong 10 phút</span>
      <span class="font-mono font-black text-amber-800 bg-white px-2.5 py-0.5 rounded-lg border border-amber-200" data-pay-countdown="${esc(o.paymentExpiresAt || '')}" data-order-id="${esc(o.id || '')}">${esc(cd.mmss)}</span>
    </div>`;
  }
  const cur = Math.max(0, SHOPEE_STEPS.findIndex(s => s.status === status));
  const pct = cur === 0 ? 12 : cur === 1 ? 32 : cur === 2 ? 56 : cur === 3 ? (o.shipperDelivered ? 88 : 76) : 100;
  return `
  <div class="mt-3">
    <progress class="shopee-progress mb-3" value="${pct}" max="100" aria-label="Tiến độ xử lý đơn hàng: ${esc(status)}"></progress>
    <ol class="grid grid-cols-5 gap-1 sm:gap-2 text-center">
      ${SHOPEE_STEPS.map((s, i) => {
        const done = i < cur || status === 'Đã giao';
        const active = i === cur && status !== 'Đã giao';
        const podWait = active && s.status === 'Đang giao' && o.shipperDelivered;
        const circleCls = done
          ? 'bg-emerald-500 text-white shadow-sm'
          : podWait
            ? 'bg-emerald-600 text-white ring-4 ring-emerald-100'
            : active
              ? 'bg-grad text-white ring-4 ring-orange-100'
              : 'bg-slate-100 text-slate-400';
        const textCls = done
          ? 'text-emerald-700 font-bold'
          : active
            ? (podWait ? 'text-emerald-700 font-extrabold' : 'text-orange-600 font-extrabold')
            : 'text-slate-400 font-medium';
        return `<li class="flex flex-col items-center min-w-0">
          <span class="w-7 h-7 sm:w-8 sm:h-8 rounded-full grid place-items-center text-xs transition ${circleCls}">
            <i class="fa-solid ${done ? 'fa-check' : s.icon}" aria-hidden="true"></i>
          </span>
          <span class="mt-1.5 text-[10px] sm:text-xs leading-tight ${textCls} line-clamp-2">${podWait ? 'Shipper đã giao' : s.short}</span>
        </li>`;
      }).join('')}
    </ol>
  </div>`;
}

/* Thẻ thông tin vận đơn & ảnh chụp giao hàng của Shipper */
function orderShippingBannerHTML(o, { showSimButton = false } = {}) {
  const hasTracking = Boolean(o.trackingCode || o.shipperName);
  const hasProof = Boolean(o.deliveryProofImage);
  if (!hasTracking && !hasProof) return '';
  const waitingAuto = o.status === 'Đang giao' && o.shipperDelivered;
  const remainTxt = waitingAuto ? formatRemaining24h(o.autoCompleteAt) : '';
  return `
  <div class="mt-4 rounded-2xl border ${waitingAuto ? 'border-emerald-200 bg-emerald-50/70' : 'border-sky-200/80 bg-sky-50/50'} p-3.5 sm:p-4 text-sm">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2 flex-wrap">
        <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-900 text-white text-xs font-extrabold">
          <i class="fa-solid fa-truck-fast text-orange-400" aria-hidden="true"></i>SPX Express
        </span>
        ${o.trackingCode ? `<span class="font-mono text-xs font-bold text-slate-700 bg-white px-2 py-0.5 rounded border border-slate-200">Mã vận đơn: ${esc(o.trackingCode)}</span>` : ''}
      </div>
      ${o.shipperName ? `<div class="text-xs text-slate-600"><i class="fa-solid fa-helmet-safety text-emerald-600 mr-1" aria-hidden="true"></i>Shipper: <b class="text-slate-900">${esc(o.shipperName)}</b>${o.shipperPhone ? ` · <span class="font-semibold">${esc(o.shipperPhone)}</span>` : ''}</div>` : '<div class="text-xs text-amber-700 font-semibold"><i class="fa-regular fa-clock mr-1" aria-hidden="true"></i>Đang chờ Shipper nhận kiện</div>'}
    </div>
    ${hasProof ? `
    <div class="mt-3 pt-3 border-t ${waitingAuto ? 'border-emerald-200/80' : 'border-sky-200/70'} flex flex-col sm:flex-row gap-3.5 items-start sm:items-center">
      <a href="${esc(o.deliveryProofImage)}" target="_blank" rel="noopener noreferrer" class="block shrink-0 rounded-xl overflow-hidden border-2 border-white shadow-md group relative" aria-label="Xem ảnh chụp giao hàng kích thước đầy đủ">
        ${imgTag(esc(o.deliveryProofImage), 'Ảnh minh chứng giao hàng ' + o.code, 'w-28 h-20 object-cover group-hover:scale-105 transition')}
        <span class="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-slate-900/75 text-white text-[10px] font-bold"><i class="fa-solid fa-magnifying-glass-plus" aria-hidden="true"></i></span>
      </a>
      <div class="min-w-0 flex-1 space-y-1">
        <div class="font-bold text-emerald-800 flex items-center gap-1.5 flex-wrap">
          <i class="fa-solid fa-camera-retro text-emerald-600" aria-hidden="true"></i>
          <span>Shipper đã chụp ảnh xác nhận giao hàng</span>
          ${o.shipperDeliveredAt ? `<span class="text-xs font-normal text-slate-500">(${fmtDate(o.shipperDeliveredAt)})</span>` : ''}
        </div>
        ${o.deliveryNote ? `<p class="text-xs text-slate-700">Ghi chú bưu tá: <b>${esc(o.deliveryNote)}</b></p>` : ''}
        ${waitingAuto ? `
          <div class="text-xs text-emerald-700 font-semibold flex flex-wrap items-center gap-2 pt-0.5">
            <span><i class="fa-solid fa-hourglass-half mr-1" aria-hidden="true"></i>Tự động chuyển sang <b>Đã giao</b> vào ${fmtDate(o.autoCompleteAt)} (${esc(remainTxt)}) nếu khách chưa bấm nhận.</span>
            ${DEMO_TOOLS && showSimButton && state.features?.passwordReset ? `<button type="button" class="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold text-[11px] transition" data-act="order-sim-24h" data-id="${esc(o.id)}"><i class="fa-solid fa-forward-fast mr-1" aria-hidden="true"></i>Giả lập qua 24h (Demo)</button>` : ''}
          </div>` : ''}
      </div>
    </div>` : ''}
  </div>`;
}

/* =====================================================================
   TRẠM GIAO HÀNG DÀNH RIÊNG CHO TÀI KHOẢN SHIPPER (#admin)
   ===================================================================== */
function renderShipperPortal() {
  const root = $('#adminRoot');
  if (!root || !state.user) return;
  const f = state.shipper.filter || 'all';
  const q = norm(state.shipper.q || '');

  const pickupPool = state.orders.filter(o => o.status === 'Đã bàn giao vận chuyển');
  const activeDelivering = state.orders.filter(o => o.status === 'Đang giao' && !o.shipperDelivered);
  const waitingCustomer = state.orders.filter(o => o.status === 'Đang giao' && o.shipperDelivered);
  const completedList = state.orders.filter(o => o.status === 'Đã giao');
  const codCollected = completedList.filter(o => o.payment === 'COD').reduce((s, o) => s + o.total, 0);

  const matchFilter = o => {
    if (f === 'pickup') return o.status === 'Đã bàn giao vận chuyển';
    if (f === 'delivering') return o.status === 'Đang giao' && !o.shipperDelivered;
    if (f === 'waiting_24h') return o.status === 'Đang giao' && o.shipperDelivered;
    if (f === 'completed') return o.status === 'Đã giao';
    return true;
  };
  const visible = state.orders.filter(o => matchFilter(o) && (!q || norm(o.code + ' ' + o.trackingCode + ' ' + o.customer.name + ' ' + o.customer.phone + ' ' + o.customer.address).includes(q)));

  const tabs = [
    ['all', 'Tất cả đơn vận chuyển', state.orders.length],
    ['pickup', 'Chờ nhận tại Shop', pickupPool.length],
    ['delivering', 'Đang đi giao', activeDelivering.length],
    ['waiting_24h', 'Đã gửi ảnh · Chờ 24h', waitingCustomer.length],
    ['completed', 'Đã giao hoàn tất', completedList.length]
  ];

  root.innerHTML = `
  <div class="max-w-6xl mx-auto px-4 py-6 space-y-5">
    <div class="rounded-3xl bg-slate-900 text-white p-5 sm:p-7 shadow-xl relative overflow-hidden">
      <div class="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-orange-500/20 blur-2xl pointer-events-none"></div>
      <div class="relative flex flex-wrap items-center justify-between gap-4">
        <div class="flex items-center gap-3.5">
          <span class="w-14 h-14 rounded-2xl bg-grad grid place-items-center text-2xl shadow-lg shadow-orange-500/30"><i class="fa-solid fa-truck-fast" aria-hidden="true"></i></span>
          <div>
            <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs font-bold mb-1">
              <i class="fa-solid fa-circle-check" aria-hidden="true"></i>Đối tác vận chuyển SPX Express
            </div>
            <h1 class="text-xl sm:text-2xl font-black">${esc(state.user.name)}</h1>
            <p class="text-xs sm:text-sm text-slate-400">${esc(state.user.email)}${state.user.phone ? ' · SĐT: ' + esc(state.user.phone) : ''}</p>
          </div>
        </div>
        <div class="flex items-center gap-2.5">
          <button type="button" class="btn-ghost !py-2 !px-3.5 !text-xs sm:!text-sm" data-act="goto-account" data-tab="profile"><i class="fa-regular fa-id-card" aria-hidden="true"></i> Hồ sơ bưu tá</button>
          <button type="button" class="btn-outline !bg-white/10 !border-white/20 !text-white hover:!bg-red-500 hover:!border-red-500 !py-2 !px-3.5 !text-xs sm:!text-sm" data-act="logout"><i class="fa-solid fa-right-from-bracket" aria-hidden="true"></i> Đăng xuất</button>
        </div>
      </div>
    </div>

    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
      <div class="bg-white rounded-2xl shadow-card p-4 flex items-center gap-3.5">
        <span class="w-12 h-12 rounded-2xl bg-cyan-100 text-cyan-700 grid place-items-center text-xl shrink-0"><i class="fa-solid fa-truck-ramp-box" aria-hidden="true"></i></span>
        <div><div class="text-xs font-semibold text-slate-500">Chờ lấy tại Shop</div><div class="text-2xl font-black text-slate-900">${pickupPool.length}</div><div class="text-[11px] text-slate-400">Kiện sẵn sàng nhận</div></div>
      </div>
      <div class="bg-white rounded-2xl shadow-card p-4 flex items-center gap-3.5">
        <span class="w-12 h-12 rounded-2xl bg-sky-100 text-sky-700 grid place-items-center text-xl shrink-0"><i class="fa-solid fa-motorcycle" aria-hidden="true"></i></span>
        <div><div class="text-xs font-semibold text-slate-500">Đang đi giao</div><div class="text-2xl font-black text-slate-900">${activeDelivering.length}</div><div class="text-[11px] text-slate-400">Cần giao &amp; chụp ảnh</div></div>
      </div>
      <div class="bg-white rounded-2xl shadow-card p-4 flex items-center gap-3.5">
        <span class="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 grid place-items-center text-xl shrink-0"><i class="fa-solid fa-camera-retro" aria-hidden="true"></i></span>
        <div><div class="text-xs font-semibold text-slate-500">Chờ tự tất toán 24h</div><div class="text-2xl font-black text-slate-900">${waitingCustomer.length}</div><div class="text-[11px] text-slate-400">Đã có ảnh giao hàng</div></div>
      </div>
      <div class="bg-white rounded-2xl shadow-card p-4 flex items-center gap-3.5">
        <span class="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 grid place-items-center text-xl shrink-0"><i class="fa-solid fa-sack-dollar" aria-hidden="true"></i></span>
        <div><div class="text-xs font-semibold text-slate-500">Đã giao thành công</div><div class="text-2xl font-black text-slate-900">${completedList.length}</div><div class="text-[11px] text-emerald-600 font-semibold">Thu hộ COD: ${vnd(codCollected)}</div></div>
      </div>
    </div>

    <div class="bg-white rounded-2xl shadow-card p-4 sm:p-5">
      <div class="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div class="flex flex-wrap gap-2">
          ${tabs.map(([id, label, cnt]) => `<button type="button" class="pill !py-1.5 !text-xs sm:!text-[13px] ${f === id ? 'on' : ''}" data-act="shipper-filter" data-filter="${id}">${label} (${cnt})</button>`).join('')}
        </div>
        <div class="relative w-full sm:w-64">
          <i class="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm" aria-hidden="true"></i>
          <input id="shipperQ" type="search" class="inp !pl-9 !py-2 !text-sm" placeholder="Tìm mã đơn, SĐT, địa chỉ..." value="${esc(state.shipper.q)}">
        </div>
      </div>

      <div class="mt-4 space-y-4" id="shipperOrderList">
        ${visible.length ? visible.map(o => shipperTaskCardHTML(o)).join('') : `
        <div class="text-center py-14 px-4">
          <div class="w-16 h-16 mx-auto rounded-full bg-slate-100 text-slate-400 grid place-items-center text-2xl"><i class="fa-solid fa-box-open" aria-hidden="true"></i></div>
          <h2 class="mt-3 font-extrabold text-slate-700">Chưa có kiện hàng nào trong mục này</h2>
          <p class="text-xs text-slate-500 mt-1">Khi Shop đóng gói và bấm "Bàn giao vận chuyển", đơn hàng sẽ xuất hiện tại đây để bạn nhận đi giao.</p>
        </div>`}
      </div>
    </div>
  </div>`;
}

function shipperTaskCardHTML(o) {
  const totalQty = (o.items || []).reduce((s, i) => s + (i.qty || 0), 0);
  const isCOD = o.payment === 'COD';
  const waiting24h = o.status === 'Đang giao' && o.shipperDelivered;
  return `
  <article class="spx-task-card p-4 sm:p-5">
    <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
      <div class="flex items-center gap-2 flex-wrap">
        <span class="font-mono font-black text-orange-600 text-sm sm:text-base">${esc(o.code)}</span>
        ${o.trackingCode ? `<span class="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">${esc(o.trackingCode)}</span>` : ''}
        <span class="badge ${statusClass(o.status)}">${waiting24h ? '📸 Đã giao · Chờ khách / 24h' : o.status}</span>
      </div>
      <div class="flex items-center gap-2">
        ${isCOD
          ? `<span class="badge bg-amber-100 text-amber-800"><i class="fa-solid fa-hand-holding-dollar" aria-hidden="true"></i>Thu hộ COD: ${vnd(o.total)}</span>`
          : `<span class="badge bg-sky-100 text-sky-700"><i class="fa-solid fa-qrcode" aria-hidden="true"></i>QR · Không thu tiền</span>`}
      </div>
    </div>

    <div class="mt-3.5 grid md:grid-cols-[1.35fr_1fr] gap-4">
      <div class="space-y-1.5 text-sm">
        <div class="text-xs font-bold uppercase tracking-wider text-slate-400">Người nhận &amp; Địa chỉ giao</div>
        <div class="font-extrabold text-slate-900 text-base">${esc(o.customer.name)} · <span class="text-orange-600">${esc(o.customer.phone)}</span></div>
        <div class="text-slate-700 font-medium leading-relaxed"><i class="fa-solid fa-location-dot text-orange-500 mr-1.5" aria-hidden="true"></i>${esc(o.customer.address)}</div>
        ${o.customer.note ? `<div class="text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-2.5 py-1.5 mt-1"><i class="fa-regular fa-comment-dots mr-1" aria-hidden="true"></i>Lưu ý từ khách: <b>${esc(o.customer.note)}</b></div>` : ''}
      </div>
      <div class="rounded-xl bg-slate-50 p-3 text-xs space-y-1.5">
        <div class="font-bold text-slate-600">Kiện hàng (${totalQty} sản phẩm)</div>
        ${o.items.slice(0, 2).map(it => `<div class="flex justify-between gap-2 text-slate-700"><span class="truncate">• ${esc(it.name)} (${esc([it.option, it.color].filter(Boolean).join('/') || 'TC')})</span><b class="shrink-0">×${it.qty}</b></div>`).join('')}
        ${o.items.length > 2 ? `<div class="text-slate-400">+ ${o.items.length - 2} mặt hàng khác…</div>` : ''}
      </div>
    </div>

    ${o.deliveryProofImage ? orderShippingBannerHTML(o, { showSimButton: true }) : ''}

    <div class="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
      <span class="text-xs text-slate-400">Đặt lúc ${fmtDate(o.createdAt)}</span>
      <div class="flex flex-wrap items-center gap-2">
        <button type="button" class="order-inspect-btn" data-act="order-view" data-id="${esc(o.id)}" aria-label="Xem chi tiết đơn ${esc(o.code)}" title="Xem chi tiết đơn hàng">
          <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
        </button>
        ${o.status === 'Đã bàn giao vận chuyển' ? `
          <button type="button" class="btn-primary !py-2 !px-4 !text-sm" data-act="shipper-pickup" data-id="${esc(o.id)}">
            <i class="fa-solid fa-motorcycle" aria-hidden="true"></i> Nhận kiện &amp; Bắt đầu giao
          </button>` : ''}
        ${o.status === 'Đang giao' && !o.shipperDelivered ? `
          <button type="button" class="btn-primary !py-2 !px-4 !text-sm" style="background:linear-gradient(135deg,#059669,#10b981)" data-act="shipper-open-pod" data-id="${esc(o.id)}">
            <i class="fa-solid fa-camera" aria-hidden="true"></i> Chụp ảnh &amp; Xác nhận đã giao
          </button>` : ''}
        ${waiting24h ? `
          <button type="button" class="btn-outline !py-1.5 !px-3 !text-xs" data-act="shipper-open-pod" data-id="${esc(o.id)}">
            <i class="fa-solid fa-image" aria-hidden="true"></i> Cập nhật lại ảnh giao hàng
          </button>` : ''}
      </div>
    </div>
  </article>`;
}

/* =====================================================================
   TAB "ĐIỀU PHỐI VẬN CHUYỂN (SHIPPER)" TRONG ADMIN / NHÂN VIÊN
   ===================================================================== */
function adminShippingDispatchHTML() {
  const readyPack = state.orders.filter(o => o.status === 'Đang chuẩn bị hàng');
  const handedOver = state.orders.filter(o => o.status === 'Đã bàn giao vận chuyển');
  const inTransit = state.orders.filter(o => o.status === 'Đang giao' && !o.shipperDelivered);
  const podPending = state.orders.filter(o => o.status === 'Đang giao' && o.shipperDelivered);
  const delivered = state.orders.filter(o => o.status === 'Đã giao');
  const shippingOrders = state.orders.filter(o => ['Đang chuẩn bị hàng', 'Đã bàn giao vận chuyển', 'Đang giao', 'Đã giao'].includes(o.status));

  return `
  <div class="space-y-5">
    <div class="grid sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
      <div class="bg-white rounded-2xl shadow-card p-4">
        <div class="text-xs font-semibold text-slate-500">Đang chuẩn bị tại kho</div>
        <div class="text-2xl font-black text-violet-700 mt-1">${readyPack.length}</div>
        <div class="text-[11px] text-slate-400 mt-0.5">Chờ đóng gói bàn giao Shipper</div>
      </div>
      <div class="bg-white rounded-2xl shadow-card p-4">
        <div class="text-xs font-semibold text-slate-500">Đã bàn giao · Chờ Shipper lấy</div>
        <div class="text-2xl font-black text-cyan-700 mt-1">${handedOver.length}</div>
        <div class="text-[11px] text-slate-400 mt-0.5">Shipper có thể nhận đơn ngay</div>
      </div>
      <div class="bg-white rounded-2xl shadow-card p-4">
        <div class="text-xs font-semibold text-slate-500">Đang giao / Đã chụp ảnh POD</div>
        <div class="text-2xl font-black text-sky-700 mt-1">${inTransit.length} <span class="text-sm font-bold text-emerald-600">(+${podPending.length} chờ 24h)</span></div>
        <div class="text-[11px] text-slate-400 mt-0.5">Tự hoàn tất sau 24h có ảnh chụp</div>
      </div>
      <div class="bg-white rounded-2xl shadow-card p-4">
        <div class="text-xs font-semibold text-slate-500">Đội ngũ Shipper hoạt động</div>
        <div class="text-2xl font-black text-emerald-700 mt-1">${state.shippers.length}</div>
        <div class="text-[11px] text-slate-400 mt-0.5 truncate">${state.shippers.map(s => s.name).join(', ') || 'Chưa có tài khoản Shipper'} · ${delivered.length} đơn đã giao</div>
      </div>
    </div>

    <div class="bg-white rounded-2xl shadow-card overflow-hidden">
      <div class="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="font-extrabold text-lg"><i class="fa-solid fa-truck-fast text-orange-500 mr-2" aria-hidden="true"></i>Điều phối vận chuyển &amp; Theo dõi Shipper</h2>
          <p class="text-xs text-slate-500 mt-0.5">Shop chỉ cần xác nhận &amp; bàn giao vận chuyển; Shipper và Khách hàng sẽ chủ động cập nhật giao nhận (hoặc tự hoàn tất sau 24h có ảnh chụp).</p>
        </div>
      </div>
      <div class="overflow-x-auto">
        <table class="tbl">
          <thead><tr><th>Mã đơn / Vận đơn</th><th>Người nhận</th><th>Shipper phụ trách</th><th>Ảnh giao hàng (POD)</th><th>Trạng thái</th><th class="text-center">Chi tiết</th></tr></thead>
          <tbody>
            ${shippingOrders.length ? shippingOrders.map(o => `<tr>
              <td class="whitespace-nowrap">
                <button type="button" class="font-mono text-xs font-bold text-orange-600 hover:underline" data-act="order-view" data-id="${esc(o.id)}">${esc(o.code)}</button>
                <div class="font-mono text-[11px] text-slate-400">${esc(o.trackingCode || 'Chưa cấp mã vận đơn')}</div>
              </td>
              <td><div class="font-semibold">${esc(o.customer.name)}</div><div class="text-xs text-slate-500">${esc(o.customer.phone)}</div></td>
              <td>${o.shipperName ? `<div class="font-semibold text-slate-800">${esc(o.shipperName)}</div><div class="text-xs text-slate-500">${esc(o.shipperPhone)}</div>` : '<span class="text-xs text-slate-400">Kho đơn chung SPX</span>'}</td>
              <td>${o.deliveryProofImage
                ? `<div class="flex items-center gap-2">${imgTag(esc(o.deliveryProofImage), 'POD ' + o.code, 'w-10 h-10 rounded-lg object-cover border border-emerald-200')}<div class="text-xs"><span class="font-bold text-emerald-700 block">Đã có ảnh</span><span class="text-[11px] text-slate-400">${o.status === 'Đang giao' ? esc(formatRemaining24h(o.autoCompleteAt)) : 'Hoàn tất'}</span></div></div>`
                : '<span class="text-xs text-slate-400">Chưa có ảnh</span>'}</td>
              <td class="whitespace-nowrap"><span class="badge ${statusClass(o.status)}">${o.status === 'Đang giao' && o.shipperDelivered ? '📸 Chờ xác nhận (24h)' : o.status}</span></td>
              <td class="text-center whitespace-nowrap">
                <button type="button" class="order-inspect-btn" data-act="order-view" data-id="${esc(o.id)}" aria-label="Xem chi tiết đơn ${esc(o.code)}">
                  <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
                </button>
              </td>
            </tr>`).join('') : '<tr><td colspan="6" class="text-center text-slate-500 py-10">Chưa có đơn hàng nào trong luồng vận chuyển.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  </div>`;
}

/* =====================================================================
   MODAL CHỤP / TẢI ẢNH BẰNG CHỨNG GIAO HÀNG (PROOF OF DELIVERY - POD)
   ===================================================================== */
function openShipperPodModal(orderId) {
  const o = state.orders.find(x => x.id === String(orderId));
  if (!o) return;
  state.podModal = {
    orderId: o.id,
    proofImage: o.deliveryProofImage || '',
    note: o.deliveryNote || 'Đã giao kiện hàng tận tay người nhận, nguyên đai nguyên kiện.'
  };
  renderShipperPodModal();
  openModal('modal-pod');
}

function renderShipperPodModal() {
  const o = state.orders.find(x => x.id === String(state.podModal.orderId));
  if (!o) return;
  const hasImg = Boolean(state.podModal.proofImage);
  const quickNotes = [
    'Đã giao kiện hàng tận tay người nhận, nguyên đai nguyên kiện.',
    'Đã gửi tại quầy lễ tân / bảo vệ theo yêu cầu của khách.',
    'Khách đã kiểm tra ngoại quan hộp hàng và nhận thành công.'
  ];
  $('#modal-pod .modal-content').innerHTML = `
  <form id="podForm" novalidate class="p-6 sm:p-7">
    <div class="flex items-center gap-3 pr-8">
      <span class="w-11 h-11 rounded-2xl bg-emerald-100 text-emerald-600 grid place-items-center text-xl shrink-0"><i class="fa-solid fa-camera-retro" aria-hidden="true"></i></span>
      <div>
        <h1 id="pod-modal-title" class="text-lg sm:text-xl font-black text-slate-900">Xác nhận giao hàng &amp; Ảnh chụp</h1>
        <p class="text-xs text-slate-500">Đơn <b class="font-mono text-orange-600">${esc(o.code)}</b> · Người nhận: <b>${esc(o.customer.name)}</b></p>
      </div>
    </div>

    <div class="mt-4">
      <div class="flex items-center justify-between gap-2 mb-1.5">
        <label class="lbl !mb-0">Ảnh chụp kiện hàng đã giao *</label>
        ${DEMO_TOOLS ? `<button type="button" class="text-xs font-bold text-emerald-700 hover:underline" data-act="pod-demo-photo">
          <i class="fa-solid fa-wand-magic-sparkles mr-1" aria-hidden="true"></i>Tạo ảnh chụp kiện hàng mẫu (Demo nhanh)
        </button>` : ''}
      </div>
      <div class="pod-dropzone ${hasImg ? 'has-img' : ''} p-4 text-center">
        ${hasImg ? `
          <img src="${esc(state.podModal.proofImage)}" alt="Ảnh minh chứng giao hàng" class="max-h-52 mx-auto rounded-xl object-contain shadow-sm border border-emerald-200 bg-white">
          <div class="mt-3 flex justify-center gap-2">
            <button type="button" class="btn-outline !py-1.5 !px-3 !text-xs" data-act="pod-pick-file"><i class="fa-solid fa-camera" aria-hidden="true"></i> Chụp / Chọn ảnh khác</button>
          </div>
        ` : `
          <div class="py-4 text-slate-500">
            <i class="fa-solid fa-cloud-arrow-up text-3xl text-emerald-500" aria-hidden="true"></i>
            <p class="text-sm font-bold text-slate-700 mt-2">Tải ảnh chụp giao hàng thực tế lên hệ thống</p>
            <p class="text-xs text-slate-400 mt-0.5">Hỗ trợ JPG, PNG, WebP (tối đa 10MB) ${DEMO_TOOLS ? 'hoặc bấm "Tạo ảnh chụp kiện hàng mẫu"' : 'hoặc chụp bằng camera'}</p>
            <button type="button" class="btn-outline mt-3 !py-2 !px-4 !text-xs" data-act="pod-pick-file"><i class="fa-solid fa-camera" aria-hidden="true"></i> Chọn ảnh từ máy / Camera</button>
          </div>
        `}
        <input id="pod-file-inp" type="file" accept="image/*" capture="environment" class="hidden" tabindex="-1" aria-hidden="true">
      </div>
      <p id="pod-err" class="field-err"></p>
    </div>

    <div class="mt-3">
      <label class="lbl" for="pod-note">Ghi chú giao hàng của Shipper</label>
      <input id="pod-note" name="note" type="text" maxlength="500" class="inp !text-sm" value="${esc(state.podModal.note)}" placeholder="VD: Đã giao tận tay khách hàng...">
      <div class="mt-2 flex flex-wrap gap-1.5">
        ${quickNotes.map(n => `<button type="button" class="text-[11px] px-2.5 py-1 rounded-full border border-slate-200 bg-slate-50 hover:border-emerald-400 hover:bg-emerald-50 text-slate-600 transition" data-act="pod-note-chip" data-note="${esc(n)}">${esc(n)}</button>`).join('')}
      </div>
    </div>

    <div class="mt-4 rounded-xl bg-amber-50 border border-amber-200/80 px-3.5 py-2.5 text-xs text-amber-900">
      <i class="fa-solid fa-clock mr-1 text-amber-600" aria-hidden="true"></i>Sau khi xác nhận kèm ảnh chụp, khách hàng có thể bấm <b>"Đã nhận được hàng"</b> ngay, hoặc hệ thống sẽ <b>tự động chuyển sang Đã giao sau 1 ngày (24 giờ)</b>.
    </div>

    <div class="mt-5 flex justify-end gap-2.5">
      <button type="button" class="btn-outline" data-act="close-modal">Hủy</button>
      <button type="submit" class="btn-primary" style="background:linear-gradient(135deg,#059669,#10b981)"><i class="fa-solid fa-circle-check" aria-hidden="true"></i> Xác nhận đã giao hàng</button>
    </div>
  </form>`;
}

async function onPodFileChosen(input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  try {
    const noteEl = $('#pod-note');
    if (noteEl) state.podModal.note = noteEl.value;
    state.podModal.proofImage = await fileToDataURL(file);
    renderShipperPodModal();
  } catch (err) {
    toast(err.message || 'Không đọc được ảnh đã chọn.', 'error');
  }
}

/* Vẽ ảnh chụp biên nhận kiện hàng thực tế bằng Canvas để demo nhanh cho giảng viên */
function generateDemoPodPhoto() {
  const o = state.orders.find(x => x.id === String(state.podModal.orderId));
  if (!o) return;
  const noteEl = $('#pod-note');
  if (noteEl) state.podModal.note = noteEl.value;

  const cv = document.createElement('canvas');
  cv.width = 720; cv.height = 460;
  const ctx = cv.getContext('2d');

  // Nền sảnh giao nhận ấm áp + hộp kiện hàng carton
  const bg = ctx.createLinearGradient(0, 0, 720, 460);
  bg.addColorStop(0, '#0f172a');
  bg.addColorStop(1, '#1e293b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 720, 460);

  // Hộp bưu kiện carton ở giữa
  ctx.fillStyle = '#d99b66';
  ctx.fillRect(60, 58, 600, 344);
  ctx.fillStyle = '#c4834b';
  ctx.fillRect(60, 58, 600, 46);
  // Băng keo niêm phong APEX SPORT
  ctx.fillStyle = '#f97316';
  ctx.fillRect(60, 92, 600, 26);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('APEX SPORT OFFICIAL · NIÊM PHONG CHÍNH HÃNG · SPX EXPRESS', 135, 110);

  // Nhãn vận đơn trắng dán trên kiện hàng
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(95, 136, 530, 236);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.strokeRect(95, 136, 530, 236);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('PHIẾU XÁC NHẬN GIAO KIỆN HÀNG (POD)', 118, 170);

  ctx.fillStyle = '#ea580c';
  ctx.font = 'bold 16px monospace';
  ctx.fillText('Mã đơn: ' + o.code + (o.trackingCode ? '  |  ' + o.trackingCode : ''), 118, 200);

  ctx.fillStyle = '#334155';
  ctx.font = '15px sans-serif';
  ctx.fillText('Người nhận: ' + o.customer.name + ' (' + o.customer.phone + ')', 118, 232);
  const addr = o.customer.address.length > 54 ? o.customer.address.slice(0, 54) + '...' : o.customer.address;
  ctx.fillText('Địa chỉ: ' + addr, 118, 260);
  ctx.fillText('Shipper giao: ' + (state.user ? state.user.name : 'SPX Express'), 118, 288);
  ctx.fillText('Thời gian chụp: ' + new Date().toLocaleString('vi-VN'), 118, 316);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText(o.payment === 'COD' ? 'Thu hộ COD: ' + vnd(o.total) : 'Thanh toán QR (0₫ thu hộ)', 118, 346);

  // Dấu mộc xanh ĐÃ GIAO HÀNG
  ctx.save();
  ctx.translate(515, 295);
  ctx.rotate(-0.18);
  ctx.strokeStyle = '#059669';
  ctx.lineWidth = 4;
  ctx.strokeRect(-88, -32, 176, 64);
  ctx.fillStyle = 'rgba(16,185,129,0.12)';
  ctx.fillRect(-88, -32, 176, 64);
  ctx.fillStyle = '#059669';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ĐÃ GIAO TẬN TAY', 0, -4);
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText('CÓ ẢNH CHỨNG THỰC', 0, 18);
  ctx.restore();

  state.podModal.proofImage = cv.toDataURL('image/jpeg', 0.86);
  renderShipperPodModal();
}

async function submitShipperPodForm() {
  const id = state.podModal.orderId;
  if (!id) return;
  const note = ($('#pod-note')?.value || '').trim();
  state.podModal.note = note;
  if (!state.podModal.proofImage) {
    const err = $('#pod-err');
    if (err) err.textContent = 'Vui lòng chụp hoặc chọn ảnh kiện hàng đã giao.';
    return;
  }
  await shipperDeliverOrder(id, state.podModal.proofImage, note);
  closeModal('modal-pod');
  renderCurrent();
  if ($('#modal-order')?.classList.contains('open')) await openOrderDetail(id);
}
