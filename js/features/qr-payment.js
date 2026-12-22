'use strict';
/* qr-payment.js
   - Tích hợp mã VietQR thật của chủ shop: Vietcombank · 1055594063 · NGUYEN HUU GIA BAO
   - Tự động cấp Mã đơn hàng vào Nội dung chuyển khoản ngay khi chọn QR
   - Tự động đối soát qua API (SePay thật + Giả lập 1 chạm): nhận đủ tiền kèm mã đơn thì nút "Đặt hàng ngay" sáng lên
   - Hỗ trợ đưa đơn về trạng thái "Đang thanh toán" đếm ngược 10 phút; quá 10 phút chưa thanh toán tự xóa sạch đơn */

let qrSessionReqTicket = 0;
let qrOrderRefreshLock = false;
let qrAutoSubmitting = false;
let qrPollInterval = null;
let qrCountdownInterval = null;

function defaultOwnerBank() {
  return state.paymentBank || {
    bankCode: 'VCB',
    bankBin: '970436',
    bankName: 'Vietcombank',
    accountNumber: '1055594063',
    accountName: 'NGUYEN HUU GIA BAO',
    fallbackQrUrl: '/assets/qr-vcb-1055594063.png',
    hasSepayToken: false
  };
}

function formatCountdown10m(expiresAt) {
  if (!expiresAt) return { expired: false, mmss: '10:00', totalSec: 600 };
  const diff = Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000);
  if (diff <= 0) return { expired: true, mmss: '00:00', totalSec: 0 };
  const m = Math.floor(diff / 60);
  const s = diff % 60;
  return {
    expired: false,
    mmss: `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`,
    totalSec: diff
  };
}

function checkoutQrSignature() {
  const mode = isBuyNowMode() ? 'buy' : 'cart';
  const t = activeCheckoutTotals();
  const c = activeCheckoutCoupon() || '';
  const u = state.user?.id || 'guest';
  return `${mode}|${t.total}|${c}|${u}`;
}

function currentBuyNowSpecForQr() {
  if (!isBuyNowMode() || !state.buyNow) return null;
  return {
    pid: state.buyNow.pid,
    option: state.buyNow.option || '',
    color: state.buyNow.color || '',
    qty: state.buyNow.qty || 1,
    couponCode: state.buyNow.coupon || null
  };
}

function syncCheckoutSubmitArea() {
  const wrap = $('#checkoutSubmitWrap');
  if (!wrap) return;
  const t = activeCheckoutTotals();
  const pay = ($('input[name="payment"]:checked') || {}).value || 'COD';

  if (!state.user) {
    wrap.innerHTML = `
      <button type="submit" form="checkoutForm" id="btnPlaceOrderMain" class="btn-primary w-full !py-3.5 text-base">
        <i class="fa-solid fa-right-to-bracket" aria-hidden="true"></i> Đăng nhập để đặt hàng
      </button>`;
    return;
  }

  if (pay !== 'QR') {
    wrap.innerHTML = `
      <button type="submit" form="checkoutForm" id="btnPlaceOrderMain" class="btn-primary w-full !py-3.5 text-base">
        <i class="fa-solid fa-circle-check" aria-hidden="true"></i> Đặt hàng ngay · ${vnd(t.total)}
      </button>`;
    return;
  }

  const s = state.qrSession;
  const isReady = Boolean(s && !s.loading && s.paid && s.amount === t.total);

  if (qrAutoSubmitting) {
    wrap.innerHTML = `
      <div class="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3.5 text-center text-sm font-extrabold text-emerald-800" role="status">
        <i class="fa-solid fa-circle-notch fa-spin mr-1.5 text-emerald-600" aria-hidden="true"></i>Đã nhận tiền · Đang hoàn tất đơn hàng...
      </div>`;
    return;
  }

  if (isReady) {
    wrap.innerHTML = `
      <button type="submit" form="checkoutForm" id="btnPlaceOrderMain" class="btn-primary btn-qr-ready w-full !py-3.5 text-base">
        <i class="fa-solid fa-circle-check" aria-hidden="true"></i> Hoàn tất đơn · Đã thanh toán ${vnd(t.total)}
      </button>
      <p class="text-xs font-bold text-emerald-700 text-center mt-2" role="status">
        <i class="fa-solid fa-bolt mr-1" aria-hidden="true"></i>Đã nhận tiền mã <span class="font-mono">${esc(s.orderCode)}</span> — vui lòng kiểm tra địa chỉ bên trái rồi bấm nút trên.
      </p>`;
    return;
  }

  wrap.innerHTML = `
    <div id="qrAutoWaitBox" class="rounded-xl border border-sky-200 bg-sky-50/80 px-4 py-3 text-center">
      <div class="text-sm font-extrabold text-sky-900 flex items-center justify-center gap-2">
        <i class="fa-solid fa-circle-notch fa-spin text-sky-600" aria-hidden="true"></i>
        <span>Chờ quét VietQR · ${vnd(t.total)}</span>
      </div>
      <p class="text-[11px] text-slate-600 mt-1">
        Quét mã QR chuyển khoản xong hệ thống sẽ <b>tự động báo Thanh toán thành công</b> ngay, không cần bấm đặt hàng.
      </p>
    </div>
    <button type="button" data-act="checkout-hold-qr" class="btn-outline w-full !py-2.5 mt-2.5 !text-xs sm:!text-sm !border-amber-300 !bg-amber-50/80 !text-amber-900 hover:!bg-amber-100">
      <i class="fa-regular fa-clock text-amber-600" aria-hidden="true"></i> Chưa chuyển khoản kịp? Đưa về Đang thanh toán (10 phút)
    </button>`;
}

async function autoSubmitPaidQrOrder() {
  if (qrAutoSubmitting) return;
  const pay = ($('input[name="payment"]:checked') || {}).value;
  if (state.view !== 'cart' || pay !== 'QR' || !state.qrSession?.paid) return;
  qrAutoSubmitting = true;
  renderQrCheckoutPanel();
  syncCheckoutSubmitArea();
  try {
    const ok = await submitCheckout();
    if (!ok) {
      renderQrCheckoutPanel();
      syncCheckoutSubmitArea();
    }
  } catch (err) {
    showApiError(err);
    renderQrCheckoutPanel();
    syncCheckoutSubmitArea();
  } finally {
    qrAutoSubmitting = false;
  }
}

async function ensureCheckoutQrSession({ forceNew = false } = {}) {
  const panel = $('#qrPanel');
  const pay = ($('input[name="payment"]:checked') || {}).value;
  if (!panel || pay !== 'QR' || !activeCheckoutLines().length || !can('cart.use')) {
    if (panel) panel.classList.add('hidden');
    syncCheckoutSubmitArea();
    return;
  }

  const sig = checkoutQrSignature();
  if (!forceNew && state.qrSession && state.qrSession.sig === sig && state.qrSession.orderCode && !state.qrSession.error) {
    renderQrCheckoutPanel();
    syncCheckoutSubmitArea();
    return;
  }

  const ticket = ++qrSessionReqTicket;
  state.qrSession = { loading: true, sig };
  renderQrCheckoutPanel();
  syncCheckoutSubmitArea();

  try {
    const buyNow = currentBuyNowSpecForQr();
    const res = await apiRequest('/payments/qr-session', 'POST', {
      ...(buyNow ? { buyNow } : {}),
      ...(forceNew ? { forceNew: true } : {})
    });
    if (ticket !== qrSessionReqTicket) return;
    state.qrSession = { ...res.session, sig, loading: false, error: '' };
    if (res.session.bank) state.paymentBank = res.session.bank;
  } catch (err) {
    if (ticket !== qrSessionReqTicket) return;
    state.qrSession = { loading: false, sig, error: err.message || 'Không khởi tạo được mã QR.' };
  }
  renderQrCheckoutPanel();
  syncCheckoutSubmitArea();
  if (state.qrSession?.paid && state.user) {
    await autoSubmitPaidQrOrder();
  }
}

function renderQrCheckoutPanel() {
  const panel = $('#qrPanel');
  if (!panel) return;
  const pay = ($('input[name="payment"]:checked') || {}).value;
  if (pay !== 'QR' || !activeCheckoutLines().length) {
    panel.classList.add('hidden');
    return;
  }
  panel.classList.remove('hidden');

  const s = state.qrSession;
  const bank = s?.bank || defaultOwnerBank();
  const t = activeCheckoutTotals();

  if (!s || s.loading) {
    panel.innerHTML = `
      <div class="flex items-center justify-center gap-3 py-8 text-sm text-slate-600">
        <i class="fa-solid fa-circle-notch fa-spin text-orange-500 text-lg" aria-hidden="true"></i>
        <span>Đang cấp mã đơn hàng &amp; tạo mã VietQR Vietcombank...</span>
      </div>`;
    return;
  }

  if (s.error) {
    panel.innerHTML = `
      <div class="text-sm text-red-600 flex flex-wrap items-center justify-between gap-2">
        <span><i class="fa-solid fa-circle-exclamation mr-1" aria-hidden="true"></i>${esc(s.error)}</span>
        <button type="button" class="btn-outline !py-1.5 !px-3 !text-xs bg-white" data-act="qr-refresh-code">Thử lại</button>
      </div>`;
    return;
  }

  const accCopyId = 'qr-chk-acc';
  const codeCopyId = 'qr-chk-code';
  const fallbackSrc = esc(s.fallbackQrUrl || '/assets/qr-vcb-1055594063.png');

  panel.innerHTML = `
    <div class="flex flex-col sm:flex-row gap-5 items-center sm:items-start">
      <div class="w-48 shrink-0 bg-white rounded-2xl p-2.5 border-2 ${s.paid ? 'border-emerald-400 ring-4 ring-emerald-100' : 'border-sky-200'} shadow-md text-center">
        <div class="text-[11px] font-extrabold text-emerald-700 tracking-wide mb-1 flex items-center justify-center gap-1">
          <i class="fa-solid fa-building-columns" aria-hidden="true"></i>${esc(bank.bankName)} · VietQR
        </div>
        <div class="w-40 h-40 mx-auto rounded-lg overflow-hidden bg-white relative">
          <img src="${esc(s.qrUrl)}" alt="Mã VietQR chuyển khoản ${esc(bank.bankName)} ${esc(bank.accountNumber)}"
               class="w-full h-full object-contain"
               onerror="this.onerror=null;this.src='${fallbackSrc}'">
          ${s.paid ? `<div class="absolute inset-0 bg-emerald-600/90 text-white flex flex-col items-center justify-center p-2 rounded-lg">
            <i class="fa-solid fa-circle-check text-3xl mb-1" aria-hidden="true"></i>
            <span class="font-black text-xs uppercase tracking-wider">Đã nhận tiền</span>
          </div>` : ''}
        </div>
        <div class="text-[10px] text-slate-400 mt-1 font-semibold">Napas 247 · Quét bằng mọi App NH</div>
      </div>

      <div class="text-sm space-y-2 flex-1 w-full min-w-0">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p class="font-extrabold text-base text-slate-900">Quét mã VietQR để chuyển khoản</p>
          <span class="badge ${s.paid ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}">
            <i class="fa-solid ${s.paid ? 'fa-circle-check' : 'fa-spinner fa-spin'}" aria-hidden="true"></i>
            ${s.paid ? 'Đã thanh toán' : 'Đang chờ chuyển khoản'}
          </span>
        </div>

        <div class="rounded-xl bg-white/90 border border-slate-200/90 p-3 space-y-1.5 text-xs sm:text-sm">
          <div class="flex justify-between gap-2"><span class="text-slate-500">Ngân hàng:</span><b class="text-emerald-800">${esc(bank.bankName)} (${esc(bank.bankCode)})</b></div>
          <div class="flex justify-between gap-2"><span class="text-slate-500">Chủ tài khoản:</span><b class="text-slate-900">${esc(bank.accountName)}</b></div>
          <div class="flex items-center justify-between gap-2">
            <span class="text-slate-500">Số tài khoản:</span>
            <span class="inline-flex items-center gap-1.5">
              <code id="${accCopyId}" class="font-mono font-extrabold text-slate-900">${esc(bank.accountNumber)}</code>
              ${typeof copyVoucherBtnHTML === 'function' ? copyVoucherBtnHTML(accCopyId, bank.accountNumber, { label: 'Chép' }) : ''}
            </span>
          </div>
          <div class="flex justify-between gap-2"><span class="text-slate-500">Số tiền cần chuyển:</span><b class="text-orange-600 text-base tabular-nums">${vnd(t.total)}</b></div>
          <div class="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
            <span class="text-slate-600 font-semibold">Nội dung (Mã đơn):</span>
            <span class="inline-flex items-center gap-1.5">
              <code id="${codeCopyId}" class="font-mono font-black text-orange-700 bg-orange-50 border border-orange-200 px-2.5 py-0.5 rounded-lg">${esc(s.orderCode)}</code>
              ${typeof copyVoucherBtnHTML === 'function' ? copyVoucherBtnHTML(codeCopyId, s.orderCode, { label: 'Chép mã' }) : ''}
            </span>
          </div>
        </div>

        <div role="status" aria-live="polite" class="rounded-xl px-3.5 py-2.5 text-xs ${s.paid ? 'bg-emerald-50 border border-emerald-200 text-emerald-800' : 'bg-sky-100/70 border border-sky-200 text-sky-950'}">
          ${s.paid
            ? `<b><i class="fa-solid fa-circle-check text-emerald-600 mr-1" aria-hidden="true"></i>Đã nhận ${vnd(s.amount)} (${esc(s.orderCode)})!</b> Hệ thống đang hoàn tất đơn hàng tự động...`
            : `<i class="fa-solid fa-satellite-dish text-sky-600 mr-1" aria-hidden="true"></i>Khi chuyển khoản đúng số tiền &amp; nội dung <b>${esc(s.orderCode)}</b>, hệ thống sẽ tự động hoàn tất đơn và hiện <b>Thanh toán thành công</b> ngay lập tức!${s.hasSepayToken ? ' <span class="text-emerald-700 font-bold">(Đã kết nối SePay thật)</span>' : ''}`}
        </div>

        ${!s.paid ? `
        <div class="flex flex-wrap items-center gap-2 pt-0.5">
          <button type="button" class="btn-outline !py-1.5 !px-3 !text-xs bg-white" data-act="qr-check-now">
            <i class="fa-solid fa-rotate text-sky-600" aria-hidden="true"></i> Tôi đã chuyển · Kiểm tra ngay
          </button>
          ${state.user ? `<button type="button" class="btn-outline !py-1.5 !px-3 !text-xs !border-emerald-300 !bg-emerald-50 !text-emerald-800 hover:!bg-emerald-100" data-act="qr-simulate-pay" data-code="${esc(s.orderCode)}" data-amount="${s.amount}">
            <i class="fa-solid fa-wand-magic-sparkles text-emerald-600" aria-hidden="true"></i> Giả lập chuyển tiền thật (Demo)
          </button>` : `<span class="text-[11px] text-amber-700 font-semibold">Đăng nhập để đối soát &amp; đặt đơn</span>`}
        </div>` : ''}
      </div>
    </div>`;
}

async function pollCheckoutQrSession(showFeedback = false) {
  const s = state.qrSession;
  if (!s || !s.orderCode || s.loading || s.paid) return;
  try {
    const res = await apiRequest('/payments/qr-session/' + encodeURIComponent(s.orderCode));
    if (!state.qrSession || state.qrSession.orderCode !== s.orderCode) return;
    const becamePaid = !state.qrSession.paid && Boolean(res.session.paid);
    state.qrSession = { ...state.qrSession, ...res.session };
    if (becamePaid) {
      await autoSubmitPaidQrOrder();
    } else if (showFeedback) {
      toast('Chưa ghi nhận giao dịch mới với nội dung ' + s.orderCode + '. Hệ thống vẫn đang tự động lắng nghe...', 'info');
    }
  } catch (err) {
    if (showFeedback) showApiError(err);
  }
}

async function simulateQrTransfer(code, amount, orderId = null) {
  if (!state.user) {
    openAuthModal('login', 'Vui lòng đăng nhập trước khi thực hiện thanh toán.');
    return;
  }
  await apiRequest('/payments/simulate-transfer', 'POST', {
    orderCode: code,
    amount: Number(amount) || 0
  });
  if (orderId) {
    await checkOrderQrPaymentNow(orderId, true);
  } else {
    await pollCheckoutQrSession(false);
  }
}

/* =====================================================================
   HỘP THOẠI & ĐẾM NGƯỢC 10 PHÚT CHO ĐƠN "ĐANG THANH TOÁN" (#modal-qr-order)
   ===================================================================== */
async function openPendingOrderQrModal(orderId) {
  state.qrModalOrderId = String(orderId);
  const res = await apiRequest('/orders/' + encodeURIComponent(orderId) + '/payment-status');
  if (res.expiredAndDeleted) {
    state.qrModalOrderId = null;
    await refreshServerState();
    renderCurrent();
    toast('Đơn hàng đã quá 10 phút chưa thanh toán nên đã tự động xóa.', 'info');
    return;
  }
  if (res.paid) {
    state.qrModalOrderId = null;
    await refreshServerState();
    renderCurrent();
    toast('Đơn hàng này đã được thanh toán thành công!', 'success');
    return;
  }
  const o = res.order;
  const bank = res.bank || defaultOwnerBank();
  const cd = formatCountdown10m(o.paymentExpiresAt);
  const accId = 'm-qr-acc-' + o.id;
  const codeId = 'm-qr-code-' + o.id;
  const fallbackSrc = esc(res.fallbackQrUrl || '/assets/qr-vcb-1055594063.png');

  openModal('modal-qr-order', `
    <div class="p-6 sm:p-7">
      <div class="flex items-center justify-between gap-3 pr-8 flex-wrap">
        <div class="flex items-center gap-2.5">
          <span class="w-11 h-11 rounded-2xl bg-amber-100 text-amber-700 grid place-items-center text-xl shrink-0"><i class="fa-solid fa-hourglass-half" aria-hidden="true"></i></span>
          <div>
            <h1 id="qr-order-modal-title" class="text-lg sm:text-xl font-black text-slate-900">Đơn hàng đang chờ thanh toán</h1>
            <p class="text-xs text-slate-500">Quét QR đúng nội dung mã đơn — quá 10 phút chưa thanh toán đơn sẽ tự biến mất</p>
          </div>
        </div>
        <div class="px-3.5 py-1.5 rounded-xl bg-amber-100 border border-amber-300 text-amber-900 font-mono font-black text-base tabular-nums">
          <i class="fa-regular fa-clock mr-1" aria-hidden="true"></i><span data-pay-countdown="${esc(o.paymentExpiresAt || '')}" data-order-id="${esc(o.id)}">${esc(cd.mmss)}</span>
        </div>
      </div>

      <div class="mt-5 rounded-2xl border border-sky-200 bg-sky-50/60 p-4 flex flex-col sm:flex-row gap-4 items-center">
        <div class="w-44 shrink-0 bg-white rounded-2xl p-2 border border-sky-200 shadow text-center">
          <div class="text-[11px] font-extrabold text-emerald-700 mb-1">${esc(bank.bankName)} · VietQR</div>
          <img src="${esc(res.qrUrl)}" alt="Mã VietQR đơn ${esc(o.code)}" class="w-36 h-36 mx-auto object-contain"
               onerror="this.onerror=null;this.src='${fallbackSrc}'">
        </div>
        <div class="flex-1 w-full text-sm space-y-1.5">
          <div class="flex justify-between gap-2"><span class="text-slate-500">Ngân hàng:</span><b class="text-emerald-800">${esc(bank.bankName)}</b></div>
          <div class="flex justify-between gap-2"><span class="text-slate-500">Chủ tài khoản:</span><b>${esc(bank.accountName)}</b></div>
          <div class="flex items-center justify-between gap-2">
            <span class="text-slate-500">Số tài khoản:</span>
            <span class="inline-flex items-center gap-1.5">
              <code id="${esc(accId)}" class="font-mono font-extrabold">${esc(bank.accountNumber)}</code>
              ${typeof copyVoucherBtnHTML === 'function' ? copyVoucherBtnHTML(accId, bank.accountNumber, { label: 'Chép' }) : ''}
            </span>
          </div>
          <div class="flex justify-between gap-2"><span class="text-slate-500">Số tiền:</span><b class="text-orange-600 text-base tabular-nums">${vnd(o.total)}</b></div>
          <div class="flex items-center justify-between gap-2 pt-1.5 border-t border-sky-200/70">
            <span class="text-slate-600 font-semibold">Nội dung:</span>
            <span class="inline-flex items-center gap-1.5">
              <code id="${esc(codeId)}" class="font-mono font-black text-orange-700 bg-white border border-orange-200 px-2 py-0.5 rounded">${esc(o.code)}</code>
              ${typeof copyVoucherBtnHTML === 'function' ? copyVoucherBtnHTML(codeId, o.code, { label: 'Chép mã' }) : ''}
            </span>
          </div>
        </div>
      </div>

      <div class="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap gap-2">
          <button type="button" class="btn-primary !py-2 !px-3.5 !text-xs sm:!text-sm" data-act="order-check-qr" data-id="${esc(o.id)}">
            <i class="fa-solid fa-rotate" aria-hidden="true"></i> Kiểm tra thanh toán
          </button>
          <button type="button" class="btn-outline !py-2 !px-3 !text-xs sm:!text-sm !border-emerald-300 !bg-emerald-50 !text-emerald-800 hover:!bg-emerald-100" data-act="order-sim-qr-pay" data-id="${esc(o.id)}" data-code="${esc(o.code)}" data-amount="${o.total}">
            <i class="fa-solid fa-wand-magic-sparkles text-emerald-600" aria-hidden="true"></i> Giả lập chuyển tiền (Demo)
          </button>
          ${state.features?.passwordReset ? `<button type="button" class="btn-outline !py-2 !px-3 !text-xs !border-red-200 !text-red-700 hover:!bg-red-50" data-act="order-sim-expire-10m" data-id="${esc(o.id)}">
            <i class="fa-solid fa-forward-fast" aria-hidden="true"></i> Tua hết 10p (Test tự xóa)
          </button>` : ''}
        </div>
        <button type="button" class="btn-outline !py-2" data-act="close-modal">Đóng</button>
      </div>
    </div>`);
}

async function checkOrderQrPaymentNow(orderId, notifyPending = false) {
  if (qrOrderRefreshLock) return;
  qrOrderRefreshLock = true;
  try {
    const res = await apiRequest('/orders/' + encodeURIComponent(orderId) + '/payment-status');
    if (res.expiredAndDeleted) {
      if ($('#modal-qr-order')?.classList.contains('open')) closeModal('modal-qr-order');
      if ($('#modal-order')?.classList.contains('open')) closeModal('modal-order');
      state.qrModalOrderId = null;
      await refreshServerState();
      renderCurrent();
      toast('Đơn hàng quá 10 phút chưa thanh toán nên đã tự động biến mất và hoàn lại kho.', 'info');
      return;
    }
    if (res.paid) {
      const wasQrModalOpen = Boolean($('#modal-qr-order')?.classList.contains('open'));
      if (wasQrModalOpen) closeModal('modal-qr-order');
      state.qrModalOrderId = null;
      await refreshServerState();
      renderCurrent();
      if ($('#modal-order')?.classList.contains('open')) await openOrderDetail(orderId);
      else if (typeof showOrderSuccess === 'function') showOrderSuccess(res.order);
      else toast(`Thanh toán đơn ${res.order.code} thành công!`, 'success');
      return;
    }
    if (notifyPending) {
      toast('Chưa nhận được giao dịch cho mã ' + res.order.code + '. Bạn vẫn còn thời gian trong bộ đếm 10 phút.', 'info');
    }
  } catch (err) {
    if (notifyPending) showApiError(err);
  } finally {
    qrOrderRefreshLock = false;
  }
}

async function simulateOrderExpire10m(orderId) {
  await apiRequest('/orders/' + encodeURIComponent(orderId) + '/action', 'POST', { action: 'simulate_expire_10m' });
  if ($('#modal-qr-order')?.classList.contains('open')) closeModal('modal-qr-order');
  if ($('#modal-order')?.classList.contains('open')) closeModal('modal-order');
  state.qrModalOrderId = null;
  await refreshServerState();
  renderCurrent();
  toast('Đã giả lập quá 10 phút chưa thanh toán: đơn hàng đã tự động biến mất!', 'info');
}

/* =====================================================================
   MODAL CẤU HÌNH VIETQR & SEPAY TRONG ADMIN (#modal-payment-cfg)
   ===================================================================== */
async function openAdminPaymentConfigModal() {
  if (!requirePerm('admin.access')) return;
  const cfg = await apiRequest('/admin/payment-config');
  const b = cfg.bank || defaultOwnerBank();
  openModal('modal-payment-cfg', `
    <form id="paymentCfgForm" novalidate class="p-6 sm:p-7">
      <div class="flex items-center gap-3 pr-8">
        <span class="w-11 h-11 rounded-2xl bg-emerald-100 text-emerald-700 grid place-items-center text-xl shrink-0"><i class="fa-solid fa-qrcode" aria-hidden="true"></i></span>
        <div>
          <h1 id="payment-cfg-title" class="text-xl font-black text-slate-900">Cổng VietQR &amp; Đối soát SePay</h1>
          <p class="text-xs text-slate-500">Tự động nhận biết khi có người chuyển khoản thật vào tài khoản Vietcombank</p>
        </div>
      </div>

      <div class="mt-4 space-y-3.5 text-sm">
        <div class="grid sm:grid-cols-2 gap-3">
          <div>
            <label class="lbl" for="pcfg-acc">Số tài khoản Vietcombank *</label>
            <input id="pcfg-acc" name="accountNumber" type="text" inputmode="numeric" class="inp font-mono font-bold" value="${esc(b.accountNumber)}" autocorrect="off" spellcheck="false" required>
          </div>
          <div>
            <label class="lbl" for="pcfg-name">Chủ tài khoản (không dấu) *</label>
            <input id="pcfg-name" name="accountName" type="text" class="inp uppercase font-bold" value="${esc(b.accountName)}" autocorrect="off" spellcheck="false" required>
          </div>
        </div>

        <div>
          <div class="flex items-center justify-between gap-2 mb-1">
            <label class="lbl !mb-0" for="pcfg-token">SePay API Token (tùy chọn — đọc tiền thật ngay trên localhost)</label>
            <span class="badge ${cfg.hasSepayToken ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}">
              ${cfg.hasSepayToken ? 'Đã gắn Token (' + esc(cfg.maskedToken) + ')' : 'Chưa gắn Token'}
            </span>
          </div>
          <input id="pcfg-token" name="sepayApiToken" type="password" class="inp font-mono" placeholder="${cfg.hasSepayToken ? 'Để trống nếu giữ nguyên Token hiện tại, hoặc dán Token mới...' : 'Dán API Token từ my.sepay.vn (Mục Cấu hình Công ty -> API Access)...'}" autocomplete="off" spellcheck="false">
          <p class="text-xs text-slate-500 mt-1.5 leading-relaxed">
            Khi dán <b>API Token</b> của <a href="https://my.sepay.vn" target="_blank" rel="noopener noreferrer" class="text-orange-600 font-semibold hover:underline">SePay.vn</a> (liên kết Vietcombank <b>${esc(b.accountNumber)}</b>), backend trên máy sẽ tự động đọc danh sách giao dịch mỗi 3 giây và mở sáng nút <b>Đặt hàng ngay</b> ngay khi người thật chuyển tiền đúng mã đơn — kể cả khi chạy <code>localhost:3000</code> không cần tên miền!
          </p>
          ${cfg.hasSepayToken ? `<label class="inline-flex items-center gap-2 text-xs text-red-600 font-semibold mt-2 cursor-pointer"><input id="pcfg-clear-token" type="checkbox" class="accent-red-500"> Xóa API Token đã lưu</label>` : ''}
        </div>
      </div>

      <div class="mt-6 pt-4 border-t border-slate-100 flex justify-end gap-2.5">
        <button type="button" class="btn-outline" data-act="close-modal">Hủy</button>
        <button type="submit" class="btn-primary"><i class="fa-solid fa-floppy-disk" aria-hidden="true"></i> Lưu cấu hình</button>
      </div>
    </form>`);
}

async function submitAdminPaymentConfig() {
  const acc = $('#pcfg-acc').value.trim();
  const name = $('#pcfg-name').value.trim().toUpperCase();
  const rawTok = $('#pcfg-token').value.trim();
  const clearTok = $('#pcfg-clear-token')?.checked;
  const payload = { accountNumber: acc, accountName: name };
  if (clearTok) payload.sepayApiToken = '';
  else if (rawTok) payload.sepayApiToken = rawTok;

  await apiMutation('/admin/payment-config', 'PUT', payload);
  closeModal('modal-payment-cfg');
  toast('Đã cập nhật cấu hình cổng VietQR & SePay!', 'success');
}

function startQrGlobalLoops() {
  if (!qrCountdownInterval) {
    qrCountdownInterval = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      const nodes = $$('[data-pay-countdown]');
      let expiredOrderId = null;
      for (const el of nodes) {
        const exp = el.getAttribute('data-pay-countdown');
        if (!exp) continue;
        const cd = formatCountdown10m(exp);
        el.textContent = cd.mmss;
        if (cd.expired && el.dataset.orderId) expiredOrderId = el.dataset.orderId;
      }
      if (expiredOrderId && !qrOrderRefreshLock) {
        checkOrderQrPaymentNow(expiredOrderId, false);
      }
    }, 1000);
  }

  if (!qrPollInterval) {
    qrPollInterval = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      const pay = ($('input[name="payment"]:checked') || {}).value;
      if (state.view === 'cart' && pay === 'QR' && state.qrSession && state.qrSession.orderCode && !state.qrSession.paid && !state.qrSession.loading) {
        pollCheckoutQrSession(false);
      }
      if ($('#modal-qr-order')?.classList.contains('open') && state.qrModalOrderId) {
        checkOrderQrPaymentNow(state.qrModalOrderId, false);
      } else if (state.view === 'account' && state.account.tab === 'orders') {
        const awaiting = state.orders.find(o => o.awaitingPayment);
        if (awaiting) checkOrderQrPaymentNow(awaiting.id, false);
      }
    }, 3000);
  }
}
