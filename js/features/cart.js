'use strict';
/* Giá trị hiển thị lấy từ MySQL; các thao tác ghi phải chờ API thành công. */
const cartCount = () => state.cart.reduce((sum, l) => sum + l.qty, 0);
function qtyInCart(pid, option, color) {
  return state.cart.filter(l => l.pid === pid && (arguments.length < 2 || (l.option === option && l.color === color))).reduce((sum,l) => sum+l.qty,0);
}
function variantStock(p, option = '', color = '') {
  return p.variants?.find(v => v.option === option && v.color === color)?.stock || 0;
}
function cartLines() { return state.cart.map(l => ({...l,p:getProduct(l.pid)})).filter(l=>l.p); }

/* ---- Luồng "Mua ngay" độc lập (KHÔNG tự đẩy sản phẩm vào giỏ hàng) ---- */
const BUY_NOW_SESSION_KEY = 'apex_buy_now';
function saveBuyNowSession() {
  try {
    if (state.buyNow) sessionStorage.setItem(BUY_NOW_SESSION_KEY, JSON.stringify(state.buyNow));
    else sessionStorage.removeItem(BUY_NOW_SESSION_KEY);
  } catch { /* bỏ qua nếu trình duyệt chặn sessionStorage */ }
}
function restoreBuyNowSession() {
  if (state.buyNow) return state.buyNow;
  try {
    const raw = sessionStorage.getItem(BUY_NOW_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.pid) return null;
    const p = getProduct(parsed.pid);
    if (!p) { sessionStorage.removeItem(BUY_NOW_SESSION_KEY); return null; }
    const stock = variantStock(p, parsed.option || '', parsed.color || '');
    if (stock <= 0) { sessionStorage.removeItem(BUY_NOW_SESSION_KEY); return null; }
    state.buyNow = {
      pid: parsed.pid,
      option: parsed.option || '',
      color: parsed.color || '',
      qty: clamp(Number(parsed.qty) || 1, 1, stock),
      coupon: parsed.coupon || null
    };
    return state.buyNow;
  } catch {
    return null;
  }
}
function clearBuyNow() {
  state.buyNow = null;
  saveBuyNowSession();
}
function startBuyNow(pid, { option = '', color = '', qty = 1 } = {}) {
  if (!requirePerm('cart.use', 'Chức năng mua hàng chỉ dành cho khách hàng.')) return false;
  const p = getProduct(pid);
  if (!p) return false;
  const stock = variantStock(p, option, color);
  if (stock <= 0) { toast('Phân loại này hiện đã hết hàng.', 'error'); return false; }
  state.buyNow = { pid, option, color, qty: clamp(qty, 1, stock), coupon: null };
  saveBuyNowSession();
  return true;
}
function isBuyNowMode() {
  return Boolean(state.buyNow && getProduct(state.buyNow.pid));
}
function buyNowLines() {
  if (!state.buyNow) return [];
  const p = getProduct(state.buyNow.pid);
  if (!p) return [];
  return [{ key: 'buynow', pid: state.buyNow.pid, option: state.buyNow.option, color: state.buyNow.color, qty: state.buyNow.qty, p }];
}
function setBuyNowQty(nextQty) {
  if (!state.buyNow) return;
  const p = getProduct(state.buyNow.pid);
  if (!p) return;
  const stock = variantStock(p, state.buyNow.option, state.buyNow.color);
  if (stock <= 0) { toast('Sản phẩm đã hết hàng.', 'error'); clearBuyNow(); go('shop'); return; }
  state.buyNow.qty = clamp(nextQty, 1, stock);
  saveBuyNowSession();
  renderCart();
}
function activeCheckoutLines() {
  return isBuyNowMode() ? buyNowLines() : cartLines();
}
function activeCheckoutCoupon() {
  return isBuyNowMode() ? (state.buyNow?.coupon || null) : state.coupon;
}
function activeCheckoutTotals() {
  const lines = activeCheckoutLines();
  return computeTotals(lines.reduce((sum, l) => sum + l.p.price * l.qty, 0), activeCheckoutCoupon());
}

async function addToCart(pid, {option='',color='',qty=1}={}) {
  if (!requirePerm('cart.use','Giỏ hàng chỉ dành cho khách hàng.')) return false;
  await apiMutation('/cart/items','POST',{pid,option,color,qty});
  updateCartBadge(true); if(state.view==='cart')renderCart();
  toast('Đã lưu sản phẩm vào giỏ hàng MySQL.','success'); return true;
}
async function setCartQty(key,qty) {
  const activeEl = document.activeElement;
  const keepFocus = activeEl && activeEl.classList?.contains('qty-inp') && activeEl.dataset.key === String(key);
  await apiMutation('/cart/items','PUT',{key,qty});
  updateCartBadge();
  renderCart();
  if (keepFocus) {
    const nextInp = $(`.qty-inp[data-qty-kind="cart"][data-key="${CSS.escape(String(key))}"]`);
    if (nextInp) { nextInp.focus(); try { const len = nextInp.value.length; nextInp.setSelectionRange(len, len); } catch {} }
  }
}

/* ---- Nhập số lượng trực tiếp bằng bàn phím (Modal sản phẩm, Giỏ hàng & Mua ngay) ---- */
const qtyInputTimers = new Map();

function syncModalQtyButtonsInPlace() {
  const m = state.modal, p = getProduct(m.pid);
  if (!p) return;
  const selectedStock = variantStock(p, m.option, m.color);
  const remain = Math.max(0, selectedStock - qtyInCart(p.id, m.option, m.color));
  const out = selectedStock <= 0;
  const decBtn = $('#modal-product [data-act="pm-dec"]');
  const incBtn = $('#modal-product [data-act="pm-inc"]');
  const addBtn = $('#modal-product [data-act="pm-add"]');
  if (decBtn) decBtn.disabled = out || m.qty <= 1;
  if (incBtn) incBtn.disabled = out || m.qty >= selectedStock;
  if (addBtn) {
    const canAdd = !out && remain >= 1 && m.qty <= remain;
    addBtn.disabled = !canAdd;
    addBtn.style.opacity = canAdd ? '' : '.5';
    addBtn.style.cursor = canAdd ? '' : 'not-allowed';
  }
}

function handleQtyTyping(inp) {
  const kind = inp.dataset.qtyKind;
  const key = inp.dataset.key || 'modal';
  const max = Math.max(1, Number(inp.dataset.max) || 1);
  if (qtyInputTimers.has(key)) { clearTimeout(qtyInputTimers.get(key)); qtyInputTimers.delete(key); }

  const raw = inp.value.replace(/\D+/g, '');
  if (!raw) {
    inp.value = '';
    return;
  }
  let num = parseInt(raw, 10);
  if (!Number.isFinite(num) || num < 1) {
    inp.value = '';
    return;
  }
  if (num > max) {
    num = max;
    toast(`Phân loại này chỉ còn tối đa ${numFmt(max)} sản phẩm trong kho.`, 'info');
  }
  inp.value = String(num);

  if (kind === 'modal') {
    state.modal.qty = num;
    syncModalQtyButtonsInPlace();
    return;
  }

  if (kind === 'buynow' && state.buyNow) {
    state.buyNow.qty = num;
    saveBuyNowSession();
    const p = getProduct(state.buyNow.pid);
    const row = inp.closest('[data-cart-row]');
    if (row) {
      const decBtn = $('[data-act="buynow-dec"]', row);
      const incBtn = $('[data-act="buynow-inc"]', row);
      if (decBtn) decBtn.disabled = num <= 1;
      if (incBtn) incBtn.disabled = num >= max;
      const lineTotal = $('[data-line-total]', row);
      if (lineTotal && p) lineTotal.textContent = vnd(p.price * num);
    }
    renderSummary();
    updateQR();
    return;
  }

  if (kind === 'cart') {
    const l = state.cart.find(x => x.key === key);
    const p = l ? getProduct(l.pid) : null;
    const row = inp.closest('[data-cart-row]');
    if (row) {
      const decBtn = $('[data-act="cart-dec"]', row);
      const incBtn = $('[data-act="cart-inc"]', row);
      if (decBtn) decBtn.disabled = num <= 1;
      if (incBtn) incBtn.disabled = num >= max;
      const lineTotal = $('[data-line-total]', row);
      if (lineTotal && p) lineTotal.textContent = vnd(p.price * num);
    }
    if (l && l.qty !== num) {
      qtyInputTimers.set(key, setTimeout(() => {
        qtyInputTimers.delete(key);
        commitQtyInput(inp).catch(showApiError);
      }, 500));
    }
  }
}

async function commitQtyInput(inp) {
  if (!inp) return;
  const kind = inp.dataset.qtyKind;
  const key = inp.dataset.key || 'modal';
  if (qtyInputTimers.has(key)) { clearTimeout(qtyInputTimers.get(key)); qtyInputTimers.delete(key); }

  const max = Math.max(1, Number(inp.dataset.max) || 1);
  const parsed = parseInt(String(inp.value || '').replace(/\D+/g, ''), 10);

  if (kind === 'modal') {
    const fallback = state.modal.qty || 1;
    const num = clamp(Number.isFinite(parsed) && parsed >= 1 ? parsed : fallback, 1, max);
    state.modal.qty = num;
    inp.value = String(num);
    syncModalQtyButtonsInPlace();
    return;
  }

  if (kind === 'buynow' && state.buyNow) {
    const fallback = state.buyNow.qty || 1;
    const num = clamp(Number.isFinite(parsed) && parsed >= 1 ? parsed : fallback, 1, max);
    inp.value = String(num);
    if (state.buyNow.qty !== num) setBuyNowQty(num);
    else { renderSummary(); updateQR(); }
    return;
  }

  if (kind === 'cart') {
    const l = state.cart.find(x => x.key === key);
    if (!l) return;
    const num = clamp(Number.isFinite(parsed) && parsed >= 1 ? parsed : l.qty, 1, max);
    inp.value = String(num);
    if (l.qty !== num) await setCartQty(key, num);
  }
}

async function flushPendingCartQtyInputs() {
  const inputs = $$('#cartItems .qty-inp');
  for (const inp of inputs) {
    await commitQtyInput(inp);
  }
}
async function removeFromCart(key) {
  await apiMutation('/cart/items','DELETE',{key});updateCartBadge();renderCart();toast('Đã xóa sản phẩm khỏi giỏ.');
}
async function clearCart() {
  await apiMutation('/cart','DELETE');updateCartBadge();renderCart();toast('Đã xóa toàn bộ giỏ hàng.');
}
function computeTotals(subtotal,couponCode) {
  const c=couponCode?COUPONS[couponCode]:null;let discount=0,couponNote='';
  if(c){if(c.min&&subtotal<c.min)couponNote='Mã giảm giá không còn đủ điều kiện áp dụng.';
    else if(c.type==='percent')discount=Math.round(subtotal*c.value/100);
    else if(c.type==='fixed')discount=Math.min(c.value,subtotal);}
  const tierDiscount=state.tier?Math.min(subtotal-discount,Math.round(subtotal*state.tier.percent/100)):0;
  discount+=tierDiscount;
  const shipping=(subtotal===0||subtotal>=FREE_SHIP_FROM||(c&&c.type==='ship'&&!couponNote))?0:SHIP_FEE;
  return{subtotal,discount,tierDiscount,shipping,total:Math.max(0,subtotal-discount)+shipping,couponNote};
}
function cartTotals(){return computeTotals(cartLines().reduce((sum,l)=>sum+l.p.price*l.qty,0),state.coupon);}
async function applyCoupon(code) {
  const normCode = String(code || '').trim().toUpperCase();
  if (!normCode) return { ok: false, msg: 'Vui lòng nhập mã giảm giá.' };
  if (isBuyNowMode()) {
    const sub = buyNowLines().reduce((sum, l) => sum + l.p.price * l.qty, 0);
    try {
      const res = await apiRequest('/coupons/validate', 'POST', { code: normCode, subtotal: sub });
      const vc = res.coupon;
      COUPONS[vc.code] = {
        type: vc.type,
        value: vc.value,
        label: vc.label,
        min: vc.min,
        secretApplied: !vc.isPublic
      };
      state.buyNow.coupon = vc.code;
      saveBuyNowSession();
      return { ok: true, msg: 'Đã áp dụng mã giảm giá cho đơn Mua ngay.' };
    } catch (error) {
      return { ok: false, msg: error.message };
    }
  }
  try{await apiMutation('/cart/coupon','PUT',{code:normCode});return{ok:true,msg:'Đã lưu mã giảm giá cho giỏ hàng.'};}
  catch(error){return{ok:false,msg:error.message};}
}
async function removeCoupon(){
  if (isBuyNowMode()) {
    if (state.buyNow.coupon && COUPONS[state.buyNow.coupon]?.secretApplied) delete COUPONS[state.buyNow.coupon];
    state.buyNow.coupon = null;
    saveBuyNowSession();
    renderSummary();
    updateQR();
    return;
  }
  await apiMutation('/cart/coupon','PUT',{code:null});renderSummary();updateQR();
}
function nextOrderCode(){return 'Cấp mã khi đặt hàng';}
async function placeOrder(customer,payment,buyNow=null,extraOpts={}){
  const payload = { customer, payment, ...(buyNow ? { buyNow } : {}), ...extraOpts };
  const result=await apiMutation('/orders','POST',payload);
  const usedCode = (buyNow?.couponCode || buyNow?.coupon || '').toUpperCase();
  if (usedCode && COUPONS[usedCode]?.secretApplied) delete COUPONS[usedCode];
  return result.order;
}
const NEXT_STATUS = {
  'Chờ xác nhận': 'Đang chuẩn bị hàng',
  'Đang chuẩn bị hàng': 'Đã bàn giao vận chuyển',
  'Đã bàn giao vận chuyển': 'Đang giao',
  'Đang giao': 'Đã giao'
};
const SHOP_STEP_BTN = {
  'Chờ xác nhận': { label: 'Xác nhận đơn hàng', icon: 'fa-circle-check' },
  'Đang chuẩn bị hàng': { label: 'Đã đóng gói · Bàn giao vận chuyển', icon: 'fa-truck-ramp-box' },
  'Đã bàn giao vận chuyển': { label: 'Xác nhận đang giao (Hộ Shipper)', icon: 'fa-truck-fast' },
  'Đang giao': { label: 'Xác nhận đã giao (Hộ khách)', icon: 'fa-house-circle-check' }
};
async function advanceOrder(id, extra = {}) {
  const order = state.orders.find(o => o.id === id);
  if (!order) return;
  await apiMutation('/orders/' + encodeURIComponent(id) + '/action', 'POST', { action: 'advance', expectedStatus: order.status, ...extra });
  toast('Đã cập nhật tiến trình đơn hàng.', 'success');
}
async function shipperPickupOrder(id) {
  await apiMutation('/orders/' + encodeURIComponent(id) + '/action', 'POST', { action: 'shipper_pickup' });
  toast('Đã nhận kiện hàng và bắt đầu đi giao!', 'success');
}
async function shipperDeliverOrder(id, proofImage, note) {
  await apiMutation('/orders/' + encodeURIComponent(id) + '/action', 'POST', { action: 'shipper_deliver', proofImage, note });
  toast('Đã lưu ảnh giao hàng! Đơn sẽ tự chuyển sang Đã giao sau 24 giờ nếu khách chưa bấm nhận.', 'success');
}
async function customerConfirmOrder(id) {
  await apiMutation('/orders/' + encodeURIComponent(id) + '/action', 'POST', { action: 'customer_confirm' });
  toast('Cảm ơn bạn đã xác nhận nhận hàng!', 'success');
}
async function simulateAutoComplete24h(id) {
  await apiMutation('/orders/' + encodeURIComponent(id) + '/action', 'POST', { action: 'simulate_24h' });
  toast('Đã giả lập trôi qua 24 giờ: hệ thống tự động chuyển đơn sang Đã giao!', 'success');
}
function canCancelOrder(o) {
  return !!o && (o.status === 'Chờ xác nhận' || o.status === 'Đang thanh toán') && o.paymentStatus !== 'paid' && (can('order.manage') || (can('order.cancelOwn') && o.userId === state.user?.id));
}
function canCustomerConfirmOrder(o) {
  return !!o && o.status === 'Đang giao' && Boolean(o.shipperDelivered) && state.user?.role === 'user' && o.userId === state.user?.id;
}
async function cancelOrder(id) {
  await apiMutation('/orders/' + encodeURIComponent(id) + '/action', 'POST', { action: 'cancel' });
  toast('Đã hủy đơn và hoàn tồn kho trong MySQL.', 'success');
}
function mockQR(text, n = 29) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  const rnd = () => { h += 0x6D2B79F5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const grid = Array.from({ length: n }, () => Array(n).fill(0));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) grid[y][x] = rnd() > 0.52 ? 1 : 0;
  const finder = (ox, oy) => {
    for (let y = -1; y <= 7; y++) for (let x = -1; x <= 7; x++) {
      const gx = ox + x, gy = oy + y;
      if (gx < 0 || gy < 0 || gx >= n || gy >= n) continue;
      const edge = x === 0 || x === 6 || y === 0 || y === 6, core = x >= 2 && x <= 4 && y >= 2 && y <= 4;
      grid[gy][gx] = (x >= 0 && x <= 6 && y >= 0 && y <= 6 && (edge || core)) ? 1 : 0;
    }
  };
  finder(0, 0); finder(n - 7, 0); finder(0, n - 7);
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (grid[y][x]) d += `M${x} ${y}h1v1h-1z`;
  return `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" class="w-full h-full" role="img" aria-label="Mã QR chuyển khoản minh họa"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${d}" fill="#0f172a"/></svg>`;
}
