'use strict';
/* state là bộ nhớ hiển thị; MySQL là nơi lưu dữ liệu nghiệp vụ. */
async function refreshServerState() {
  const data = await apiRequest('/bootstrap');
  state.products = data.products;
  for (const [id, count] of [['statProducts', state.products.length], ['statBrands', new Set(state.products.map(p => p.brand)).size]]) {
    const el = document.getElementById(id);
    if (el) { el.dataset.count = count; el.textContent = numFmt(count); }
  }
  const maxOff = Math.max(0, ...state.products.map(p => p.oldPrice > p.price ? Math.round((1 - p.price / p.oldPrice) * 100) : 0));
  const offBadge = document.getElementById('statDiscount');
  if (offBadge) offBadge.textContent = maxOff;
  state.orders = data.orders;
  state.users = data.users;
  state.shippers = data.shippers || [];
  state.adminVouchers = data.adminVouchers || [];
  state.paymentBank = data.paymentBank || null;
  state.catalog = data.catalog || null;
  state.adminReviews = data.adminReviews || [];
  state.reviewsReady = Boolean(data.reviewsReady);
  state.user = data.user;
  state.tier = data.tier || null;
  state.tiers = data.tiers || [];
  state.tierEditable = Boolean(data.tierEditable);
  state.addresses = data.addresses || [];
  if (!state.addresses.some(a => a.id === state.selectedAddressId)) {
    const def = state.addresses.find(a => a.isDefault) || state.addresses[0];
    state.selectedAddressId = def ? def.id : null;
  }
  state.cart = data.cart;
  state.coupon = data.coupon;
  state.features = data.features || {};
  if (typeof chat !== 'undefined' && chat.open) chatSyncOwner();
  if (data.categories && Object.keys(data.categories).length) {
    for (const key of Object.keys(CATEGORIES)) delete CATEGORIES[key];
    Object.assign(CATEGORIES, data.categories);
    const footer = $('#footerCats');
    if (footer) footer.innerHTML = Object.entries(CATEGORIES).map(([id, c]) => `<li><button data-act="goto-cat" data-cat="${esc(id)}" class="hover:text-orange-400">${esc(c.name)}</button></li>`).join('');
  }
  const buyNowCode = state.buyNow?.coupon ? String(state.buyNow.coupon).toUpperCase() : '';
  const prevBuyNowSecret = buyNowCode && COUPONS[buyNowCode]?.secretApplied ? COUPONS[buyNowCode] : null;
  for (const key of Object.keys(COUPONS)) delete COUPONS[key];
  Object.assign(COUPONS, data.coupons);
  if (prevBuyNowSecret && !COUPONS[buyNowCode]) COUPONS[buyNowCode] = prevBuyNowSecret;
  for (const key of Object.keys(PERMISSIONS)) delete PERMISSIONS[key];
  Object.assign(PERMISSIONS, data.permissions);
}
async function initData() { await refreshServerState(); }
