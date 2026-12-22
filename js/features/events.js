'use strict';
/* events.js
   Xử lý sự kiện (ủy quyền): handleAction + bindEvents. */

/* =====================================================================
   14. XỬ LÝ SỰ KIỆN (ỦY QUYỀN TRÊN document)
   ===================================================================== */
async function handleAction(act, el, e) {
  const C = state.carousel, d = el.dataset;
  /* Quyền giao diện chỉ hỗ trợ hiển thị; API kiểm tra lại quyền nghiệp vụ. */
  if (act.startsWith('adm-') && !requirePerm('dashboard.access')) return;
  if ((['adm-add','adm-edit','adm-del','vf-gen-code'].includes(act) || /^adm-(voucher|cat|brand|review)-/.test(act)) && !requirePerm('product.manage')) return;
  if ((act.startsWith('adm-user-') || act.startsWith('adm-pw-')) && !requirePerm('user.manage')) return;
  if (/^adm-(history|report)-/.test(act) && !requirePerm('audit.view')) return;
  if (act.startsWith('adm-ai-') && !requirePerm('admin.access')) return;
  const cartAction = act.startsWith('cart-') || act.startsWith('buynow-') || act.startsWith('coupon-') || ['c-add', 'quick-add', 'pm-add', 'pm-buy', 'pm-inc', 'pm-dec', 'voucher-apply-now', 'checkout-hold-qr', 'qr-check-now', 'qr-refresh-code', 'qr-simulate-pay'].includes(act);
  if (cartAction && !requirePerm('cart.use', 'Chức năng mua hàng chỉ dành cho khách hàng.')) return;
  switch (act) {
    /* --- Điều hướng & chung --- */
    case 'chat-toggle': setChatOpen(!chat.open); break;
    case 'chat-close': setChatOpen(false); $('#chatToggle').focus(); break;
    case 'chat-quick': chatSend(d.q, true); break;
    case 'adm-ai-open': await openChatSettings(); break;
    case 'adm-ai-models': await checkAi('models'); break;
    case 'adm-ai-test': await checkAi('test'); break;
    case 'adm-ai-remove': await removeAiKey(); break;
    case 'chat-product': openProductModal(d.id); break;
    case 'close-modal': { const m = el.closest('.modal'); closeModal(m ? m.id : modalStack[modalStack.length - 1]); break; }
    case 'confirm-yes': resolveConfirm(true); break;
    case 'confirm-no': resolveConfirm(false); break;
    case 'scroll-deals': $('#deals').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' }); break;
    case 'copy-code':
      try { navigator.clipboard.writeText(d.code).then(() => toast(`Đã sao chép mã ${d.code}`, 'success'), () => toast(`Mã của bạn: ${d.code}`)); }
      catch (err) { toast(`Mã của bạn: ${d.code}`); }
      break;
    case 'goto-cat': state.filters = { ...defaultFilters(), cat: d.cat }; $('#searchInput').value = ''; $('#searchInputM').value = ''; go('shop'); break;
    case 'suggest-open': hideSuggest(); openProductModal(d.id); break;
    case 'suggest-all': submitSearch($('#searchInput').value || $('#searchInputM').value); break;
    case 'success-home': closeModal('modal-success'); go('home'); break;
    case 'success-shop': closeModal('modal-success'); go('shop'); break;

    /* --- Vòng xoay 3D --- */
    case 'c-select':
      if (Date.now() - swipedAt < 350) break;
      if (C.selected === Number(d.idx)) carouselDeselect(); else carouselSelect(Number(d.idx));
      break;
    case 'c-opt': {
      C.opt[d.pid] = d.val;
      $$(`#cStage [data-act="c-opt"][data-pid="${CSS.escape(d.pid)}"]`).forEach(b => b.classList.toggle('chip-on', b.dataset.val === d.val));
      updateCarouselPurchase(d.pid);
      break;
    }
    case 'c-color': {
      C.color[d.pid] = d.val;
      $$(`#cStage [data-act="c-color"][data-pid="${CSS.escape(d.pid)}"]`).forEach(b => b.classList.toggle('chip-on', b.dataset.val === d.val));
      const p = getProduct(d.pid), img = $('.c-img img', el.closest('.c-card'));
      if (p && img) img.src = productImage(p, d.val) || PLACEHOLDER;
      updateCarouselPurchase(d.pid);
      break;
    }
    case 'c-add': {
      const p = getProduct(d.pid);
      if (p) { await addToCart(p.id, { option: C.opt[p.id] || p.options[0] || '', color: C.color[p.id] || p.colors[0] || '', qty: 1 }); updateCarouselPurchase(p.id); }
      break;
    }
    case 'c-detail': openProductModal(d.pid); break;
    case 'c-dot': carouselGoTo(Number(d.idx)); break;

    /* --- Cửa hàng --- */
    case 'open-product': openProductModal(d.id); break;
    case 'quick-add': {
      const p = getProduct(d.id);
      if (!p) break;
      if (p.options.length || p.colors.length > 1) openProductModal(p.id);
      else await addToCart(p.id, { color: p.colors[0] || '', qty: 1 });
      break;
    }
    case 'f-cat': state.filters.cat = d.cat; state.filters.sub = 'all'; state.filters.limit = PAGE_SIZE; renderShop(); break;
    case 'f-sub': state.filters.sub = d.sub; state.filters.limit = PAGE_SIZE; renderShop(); break;
    case 'load-more': { const prev = state.filters.limit; state.filters.limit += PAGE_SIZE; renderShop(prev); break; }
    case 'clear-q': state.filters.q = ''; $('#searchInput').value = ''; $('#searchInputM').value = ''; state.filters.limit = PAGE_SIZE; renderShop(); break;
    case 'clear-filters': state.filters = defaultFilters(); $('#searchInput').value = ''; $('#searchInputM').value = ''; renderShop(); break;

    /* --- Modal sản phẩm --- */
    case 'pm-opt': state.modal.option = d.val; rerenderProductModal(); break;
    case 'pm-color': state.modal.color = d.val; state.modal.swap = true; rerenderProductModal(); break;
    case 'pm-dec': state.modal.qty = Math.max(1, state.modal.qty - 1); rerenderProductModal(); break;
    case 'pm-inc': state.modal.qty += 1; rerenderProductModal(); break;
    case 'pm-add': { const m = state.modal; if (await addToCart(m.pid, { option: m.option, color: m.color, qty: m.qty })) { m.qty = 1; rerenderProductModal(); } break; }
    case 'pm-buy': { const m = state.modal; if (startBuyNow(m.pid, { option: m.option, color: m.color, qty: m.qty })) { closeModal('modal-product'); goCheckoutBuyNow(); } break; }

    /* --- Mua ngay (không tự cho vào giỏ hàng) --- */
    case 'buynow-inc': if (state.buyNow) setBuyNowQty(state.buyNow.qty + 1); break;
    case 'buynow-dec': if (state.buyNow) setBuyNowQty(state.buyNow.qty - 1); break;
    case 'buynow-edit': {
      if (state.buyNow) {
        const b = { ...state.buyNow };
        openProductModal(b.pid);
        state.modal.option = b.option;
        state.modal.color = b.color;
        state.modal.qty = b.qty;
        renderProductModal();
      }
      break;
    }
    case 'buynow-cancel': clearBuyNow(); go('shop'); break;

    /* --- Giỏ hàng --- */
    case 'cart-inc': { const l = state.cart.find(x => x.key === d.key); if (l) await setCartQty(l.key, l.qty + 1); break; }
    case 'cart-dec': { const l = state.cart.find(x => x.key === d.key); if (l) await setCartQty(l.key, l.qty - 1); break; }
    case 'cart-remove': await removeFromCart(d.key); break;
    case 'cart-clear': {
      const ok = await confirmDialog({ title: 'Xóa toàn bộ giỏ hàng?', message: 'Tất cả sản phẩm trong giỏ sẽ bị xóa.', okText: 'Xóa tất cả', danger: true, icon: 'fa-trash-can' });
      if (ok) await clearCart();
      break;
    }
    case 'coupon-apply': {
      const r = await applyCoupon($('#couponInput').value);
      if (r.ok) { toast(r.msg, 'success'); renderSummary(); updateQR(); }
      else { $('#couponErr').textContent = r.msg; $('#couponInput').classList.add('is-invalid'); }
      break;
    }
    case 'coupon-quick-apply': {
      const inp = $('#couponInput');
      if (inp) inp.value = d.code;
      const r = await applyCoupon(d.code);
      if (r.ok) { toast(r.msg, 'success'); renderSummary(); updateQR(); }
      else { if ($('#couponErr')) $('#couponErr').textContent = r.msg; if (inp) inp.classList.add('is-invalid'); }
      break;
    }
    case 'voucher-apply-now': {
      if (cartLines().length > 0) {
        const r = await applyCoupon(d.code);
        go('cart');
        if (r.ok) { toast(r.msg, 'success'); renderSummary(); updateQR(); }
        else {
          toast(r.msg, 'info');
          const inp = $('#couponInput');
          if (inp) inp.value = d.code;
          if ($('#couponErr')) $('#couponErr').textContent = r.msg;
        }
      } else {
        try { await navigator.clipboard.writeText(d.code); } catch { legacyClipboardWrite(d.code); }
        toast(`Đã chép mã ${d.code}! Hãy chọn sản phẩm vào giỏ để áp ưu đãi.`, 'success');
        go('shop');
      }
      break;
    }
    case 'coupon-remove': await removeCoupon(); toast('Đã gỡ mã giảm giá'); break;
    case 'checkout-hold-qr': await submitCheckout({ holdPendingPayment: true }); break;
    case 'qr-check-now': await pollCheckoutQrSession(true); break;
    case 'qr-refresh-code': await ensureCheckoutQrSession({ forceNew: true }); break;
    case 'qr-simulate-pay': await simulateQrTransfer(d.code, d.amount); break;
    case 'order-open-qr': closeModal('modal-order'); await openPendingOrderQrModal(d.id); break;
    case 'order-check-qr': await checkOrderQrPaymentNow(d.id, true); break;
    case 'order-sim-qr-pay': await simulateQrTransfer(d.code, d.amount, d.id); break;
    case 'order-sim-expire-10m': await simulateOrderExpire10m(d.id); break;
    case 'adm-payment-cfg': await openAdminPaymentConfigModal(); break;
    case 'adm-confirm-qr-paid': {
      await apiMutation('/orders/' + encodeURIComponent(d.id) + '/action', 'POST', { action: 'confirm_qr_paid' });
      toast('Đã xác nhận nhận tiền chuyển khoản! Đơn chuyển sang Chờ xác nhận.', 'success');
      if (state.view === 'admin') renderAdmin();
      if ($('#modal-order')?.classList.contains('open')) await openOrderDetail(d.id);
      break;
    }

    /* --- Sổ địa chỉ & Bộ chọn hành chính 2 cấp (Shopee / Lazada) --- */
    case 'addr-open-book': openAddressBookModal(); break;
    case 'addr-open-form': openAddressFormModal(null, false); break;
    case 'addr-edit': openAddressFormModal(d.id, false); break;
    case 'addr-edit-suggest': openAddressFormModal(d.id, true); break;
    case 'addr-apply-suggest': await applySuggestedSavedAddress(d.id); break;
    case 'addr-set-default': {
      await apiMutation('/addresses/' + encodeURIComponent(d.id) + '/default', 'POST', {});
      state.selectedAddressId = d.id;
      if (state.view === 'account') renderAccount(); else if (state.view === 'cart') renderCart();
      toast('Đã thiết lập địa chỉ mặc định.', 'success');
      break;
    }
    case 'addr-del': {
      const a = getUserAddress(d.id);
      if (!a) break;
      const ok = await confirmDialog({
        title: 'Xóa địa chỉ nhận hàng?',
        message: `Địa chỉ <b>${esc(a.fullAddress)}</b> sẽ bị xóa khỏi sổ địa chỉ của bạn.`,
        okText: 'Xóa địa chỉ', danger: true, icon: 'fa-trash-can'
      });
      if (ok) {
        await apiMutation('/addresses/' + encodeURIComponent(d.id), 'DELETE', {});
        if (state.view === 'account') renderAccount(); else if (state.view === 'cart') renderCart();
        toast('Đã xóa địa chỉ nhận hàng.');
      }
      break;
    }
    case 'addr-toggle-picker': {
      const ctx = getPickerCtx(d.ctx);
      ctx.pickerOpen = !ctx.pickerOpen;
      if (ctx.pickerOpen) ctx.pickerTab = (ctx.provinceCode && !ctx.wardCode) ? 'ward' : 'province';
      rerenderRegionPicker(d.ctx, ctx.pickerOpen);
      break;
    }
    case 'addr-picker-tab': {
      const ctx = getPickerCtx(d.ctx);
      if (d.tab === 'ward' && !ctx.provinceCode) break;
      ctx.pickerTab = d.tab;
      ctx.pickerQ = '';
      rerenderRegionPicker(d.ctx, true);
      break;
    }
    case 'addr-pick-prov': {
      const ctx = getPickerCtx(d.ctx);
      if (ctx.provinceCode !== d.code) ctx.wardCode = '';
      ctx.provinceCode = d.code;
      ctx.pickerTab = 'ward';
      ctx.pickerQ = '';
      rerenderRegionPicker(d.ctx, true);
      break;
    }
    case 'addr-pick-ward': {
      const ctx = getPickerCtx(d.ctx);
      ctx.wardCode = d.code;
      ctx.pickerOpen = false;
      ctx.pickerQ = '';
      if (d.ctx === 'modal') { setAfErr('region', ''); scheduleModalMapLocate(); }
      else setFieldError('region', '');
      rerenderRegionPicker(d.ctx, false);
      $(d.ctx === 'modal' ? '#af-street' : '#f-street')?.focus();
      break;
    }
    case 'addr-clear-region': {
      const ctx = getPickerCtx(d.ctx);
      ctx.provinceCode = '';
      ctx.wardCode = '';
      ctx.pickerTab = 'province';
      ctx.pickerQ = '';
      ctx.pickerOpen = true;
      rerenderRegionPicker(d.ctx, true);
      break;
    }
    case 'addr-toggle-legacy': {
      const ctx = getPickerCtx(d.ctx);
      ctx.legacyOpen = !ctx.legacyOpen;
      if (d.ctx === 'modal') {
        ctx.name = $('#af-name')?.value || ctx.name;
        ctx.phone = $('#af-phone')?.value || ctx.phone;
        ctx.street = $('#af-street')?.value || ctx.street;
        renderAddressFormModal();
        if (ctx.legacyOpen) $('#af-legacy-inp')?.focus();
      } else {
        renderCheckoutAddressSection();
        if (ctx.legacyOpen) $('#inline-legacy-inp')?.focus();
      }
      break;
    }
    case 'addr-run-legacy': await runLegacyConvert(d.ctx); if (d.ctx === 'modal') scheduleModalMapLocate(); break;
    case 'addr-locate-map': await locateAddressOnMap(d.ctx || 'modal', true); break;
    case 'addr-map-setmode': setAddressMapMode(d.mode); break;
    case 'addr-map-fly': flyAddressMapToSovereign(d.target); break;
    case 'addr-pick-candidate': {
      const ctx = getPickerCtx(d.ctx);
      ctx.wardCode = d.code;
      ctx.pickerOpen = false;
      ctx.candidates = [];
      if (d.ctx === 'modal') {
        const p = getProvinceByCode(ctx.provinceCode);
        const w = p ? getWardByCode(p.code, d.code) : null;
        ctx.legacyNote = w ? `Đã chọn ${w.name}, ${p.name}.` : '';
        ctx.name = $('#af-name')?.value || ctx.name;
        ctx.phone = $('#af-phone')?.value || ctx.phone;
        ctx.street = $('#af-street')?.value || ctx.street;
        renderAddressFormModal();
      } else {
        rerenderRegionPicker('inline', false);
      }
      break;
    }

    /* --- Admin --- */
    case 'adm-tab': state.admin.tab = d.tab; renderAdmin(); break;
    case 'adm-chart-range': setChartRange(d.range); break;
    case 'adm-cat-new': openCategoryModal(null); break;
    case 'adm-cat-edit': openCategoryModal(d.id); break;
    case 'adm-cat-del': await deleteCatalogItem('categories', d.id); break;
    case 'adm-brand-new': openBrandModal(null); break;
    case 'adm-brand-edit': openBrandModal(d.id); break;
    case 'adm-brand-del': await deleteCatalogItem('brands', d.id); break;
    case 'adm-review-toggle': await toggleReview(d.id); break;
    case 'adm-review-del': await deleteReview(d.id); break;
    case 'adm-user-new': openUserModal(null); break;
    case 'adm-user-edit': openUserModal(d.id); break;
    case 'rv-open': closeModal('modal-order'); openProductModal(d.id); break;
    case 'rv-scroll': $('#pm-reviews')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); break;
    case 'rv-delete': await deleteReview(d.id, d.pid); break;
    case 'adm-report-range': setReportRange(d.range); break;
    case 'adm-report-apply': applyReportDates(); break;
    case 'adm-report-export': await exportReport(); break;
    case 'adm-history-refresh': await loadAdminHistory(); break;
    case 'adm-history-older': await loadAdminHistory(d.before); break;
    /* --- Tài khoản --- */
    case 'open-auth': openAuthModal(d.tab || 'login'); break;
    case 'auth-tab': switchAuthTab(d.tab); break;
    case 'forgot-resend': await resendResetCode(); break;
    case 'forgot-fill': { const i = $('#rs-code'); if (i) { i.value = forgot.code; i.dispatchEvent(new Event('input', { bubbles: true })); $('#rs-pass').focus(); } break; }
    case 'toggle-pass': {
      const inp = document.getElementById(d.target);
      if (inp) {
        const show = inp.type === 'password';
        inp.type = show ? 'text' : 'password';
        el.setAttribute('aria-pressed', String(show));
        el.innerHTML = '<i class="fa-regular ' + (show ? 'fa-eye-slash' : 'fa-eye') + '"></i>';
      }
      break;
    }
    case 'toggle-usermenu': toggleUserMenu(); break;
    case 'goto-account': closeUserMenu(); state.account.tab = d.tab || 'profile'; go('account'); if (state.view === 'account') renderAccount(); break;
    case 'goto-admin': closeUserMenu(); go('admin'); break;
    case 'acc-tab': state.account.tab = d.tab; renderAccount(); break;
    case 'logout': {
      closeUserMenu();
      if (!state.user) break;
      const ok = await confirmDialog({
        title: 'Đăng xuất tài khoản?',
        message: `Bạn có chắc chắn muốn đăng xuất khỏi tài khoản <b>${esc(state.user.name)}</b> không?`,
        okText: 'Đăng xuất',
        cancelText: 'Ở lại',
        danger: true,
        icon: 'fa-right-from-bracket'
      });
      if (!ok) break;
      await logoutUser(); renderUserArea(); updateCartBadge(); resetCheckoutForm();
      if (state.view === 'account') go('home'); else renderCurrent();
      toast('Đã đăng xuất');
      break;
    }
    case 'adm-user-role': {
      const u = getUser(d.id);
      if (!u) break;
      const ok = await confirmDialog({ title: 'Đổi vai trò thành '+(ROLES[d.role]||d.role)+'?',
        message: `<b>${esc(u.name)}</b> sẽ chuyển sang vai trò <b>${esc(ROLES[d.role]||d.role)}</b>. Các phiên đăng nhập cũ sẽ bị thu hồi.`,
        okText: 'Xác nhận', icon: 'fa-user-shield' });
      if (ok && await setUserRole(d.id, d.role)) renderAdmin();
      break;
    }
    case 'adm-user-pw': openAdminPasswordModal(d.id); break;
    case 'adm-pw-gen': generateAdminRandomPw(); break;
    case 'adm-pw-copy': {
      const inp = $('#apw-new');
      if (!inp || !inp.value) { toast('Hãy nhập hoặc tạo mật khẩu trước khi sao chép.', 'info'); break; }
      try { navigator.clipboard.writeText(inp.value).then(() => toast('Đã sao chép mật khẩu vào bộ nhớ tạm.', 'success'), () => toast('Mật khẩu: ' + inp.value)); }
      catch { toast('Mật khẩu: ' + inp.value); }
      break;
    }
    case 'adm-user-lock': if (await toggleUserLock(d.id)) renderAdmin(); break;
    case 'adm-user-del': {
      const u = getUser(d.id);
      if (!u) break;
      const ok = await confirmDialog({ title: 'Xóa tài khoản này?', message: `Tài khoản <b>${esc(u.name)}</b> (${esc(u.email)}) sẽ ngừng hoạt động. Các đơn hàng cũ vẫn được giữ lại.`,
        okText: 'Xóa tài khoản', danger: true, icon: 'fa-user-xmark' });
      if (ok && await deleteUser(d.id)) renderAdmin();
      break;
    }
    case 'adm-add': openProductForm(null); break;
    case 'adm-edit': openProductForm(d.id); break;
    case 'pf-apply-all-stock': applyBulkVariantStock(); break;
    case 'pf-cat-mode': togglePfCategoryMode(d.mode); break;
    case 'pf-sub-mode': togglePfSubMode(d.mode); break;
    case 'adm-del': {
      const p = getProduct(d.id);
      if (!p) break;
      const ok = await confirmDialog({ title: 'Xóa sản phẩm này?', message: `Sản phẩm <b>${esc(p.name)}</b> sẽ ngừng hiển thị trong cửa hàng; lịch sử đơn vẫn được giữ.`, okText: 'Xóa sản phẩm', danger: true, icon: 'fa-trash' });
      if (ok) { await apiMutation('/admin/products/' + encodeURIComponent(d.id), 'DELETE'); toast(`Đã xóa "${p.name}"`, 'success'); refreshAfterDataChange(); }
      break;
    }
    case 'adm-voucher-filter': state.admin.voucherFilter = d.filter; renderAdmin(); break;
    case 'adm-voucher-add': openVoucherModal(null); break;
    case 'adm-voucher-edit': openVoucherModal(d.id); break;
    case 'adm-voucher-toggle': await toggleAdminVoucher(d.id); break;
    case 'adm-voucher-del': await deleteAdminVoucher(d.id); break;
    case 'vf-gen-code': generateRandomVoucherCode(); break;
    case 'img-pick': { const inp = slotInput(d.slot); if (inp) inp.click(); break; }
    case 'img-clear': clearSlotImage(d.slot); break;
    case 'adm-order-filter': state.admin.orderStatus = d.status; renderAdmin(); break;
    case 'shipper-filter': state.shipper.filter = d.filter; renderAdmin(); break;
    case 'order-view': await openOrderDetail(d.id); break;
    case 'adm-order-next': {
      const shSel = $('#ord-assign-shipper');
      const extra = shSel && shSel.value ? { shipperCode: shSel.value } : {};
      await advanceOrder(d.id, extra);
      if (state.view === 'admin') renderAdmin();
      if ($('#modal-order')?.classList.contains('open')) await openOrderDetail(d.id);
      break;
    }
    case 'shipper-pickup':
      await shipperPickupOrder(d.id);
      renderCurrent();
      if ($('#modal-order')?.classList.contains('open')) await openOrderDetail(d.id);
      break;
    case 'shipper-open-pod':
      openShipperPodModal(d.id);
      break;
    case 'pod-pick-file':
      $('#pod-file-inp')?.click();
      break;
    case 'pod-demo-photo':
      generateDemoPodPhoto();
      break;
    case 'pod-note-chip': {
      const inp = $('#pod-note');
      if (inp) { inp.value = d.note; state.podModal.note = d.note; }
      break;
    }
    case 'order-confirm-received': {
      const ok = await confirmDialog({
        title: 'Xác nhận đã nhận được hàng?',
        message: 'Bạn xác nhận đã nhận đủ kiện hàng và chuyển trạng thái đơn sang <b>Đã giao</b>?',
        okText: 'Đã nhận được hàng',
        cancelText: 'Chưa nhận',
        icon: 'fa-house-circle-check'
      });
      if (ok) { await customerConfirmOrder(d.id); closeModal('modal-order'); renderCurrent(); }
      break;
    }
    case 'order-sim-24h':
      await simulateAutoComplete24h(d.id);
      renderCurrent();
      if ($('#modal-order')?.classList.contains('open')) await openOrderDetail(d.id);
      break;
    case 'order-cancel': {
      const ok = await confirmDialog({ title: 'Hủy đơn hàng này?', message: 'Đơn sẽ chuyển sang "Đã hủy" và số lượng sản phẩm được hoàn lại kho.', okText: 'Hủy đơn', danger: true, icon: 'fa-ban' });
      if (ok) { await cancelOrder(d.id); closeModal('modal-order'); renderCurrent(); }
      break;
    }
  }
}

function bindEvents() {
  /* Click ủy quyền */
  document.addEventListener('click', async e => {
    const el = e.target.closest('[data-act]');
    if (el) {
      const button = el.tagName === 'BUTTON', disabled = el.disabled;
      if (disabled) return;
      try { if (button) el.disabled = true; await handleAction(el.dataset.act, el, e); }
      catch (error) { showApiError(error); }
      finally { if (button) { el.disabled = disabled; if (el.dataset.act === 'c-add') updateCarouselPurchase(el.dataset.pid); } }
    }
    /* Bấm ra ngoài vòng xoay -> thu sản phẩm đang phóng to về */
    if (state.carousel.selected >= 0 && !e.target.closest('#cStage') && !e.target.closest('.c-arrow') && !e.target.closest('.modal') && !(el && el.dataset.act === 'c-dot')) carouselDeselect();
    if (!e.target.closest('#searchWrap') && !e.target.closest('#searchInputM') && !e.target.closest('.suggest')) hideSuggest();
    if (!e.target.closest('#userArea')) closeUserMenu();
    if (!e.target.closest('.addr-picker-wrap') && !el?.dataset.act?.startsWith('addr-')) closeAllAddrPickers();
  });

  /* Bàn phím: Enter/Space trên thẻ, Esc, mũi tên, giữ focus trong modal */
  document.addEventListener('keydown', e => {
    const t = e.target;
    if (t.classList && t.classList.contains('qty-inp')) {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); t.blur(); return; }
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        const max = Math.max(1, Number(t.dataset.max) || 1);
        const cur = parseInt(t.value, 10) || 1;
        t.value = String(clamp(cur + (e.key === 'ArrowUp' ? 1 : -1), 1, max));
        handleQtyTyping(t);
        return;
      }
    }
    if (e.key === 'Enter' && !e.isComposing) {
      if (t.id === 'pf-bulk-stock') { e.preventDefault(); applyBulkVariantStock(); return; }
      if (t.dataset && t.dataset.vstock === '1') { e.preventDefault(); t.blur(); return; }
      if (t.id === 'af-legacy-inp') { e.preventDefault(); runLegacyConvert('modal').catch(showApiError); return; }
      if (t.id === 'inline-legacy-inp') { e.preventDefault(); runLegacyConvert('inline').catch(showApiError); return; }
      if (t.dataset && t.dataset.addrSearch) {
        e.preventDefault();
        const firstOpt = $(`[data-picker-list="${t.dataset.addrSearch}"] .addr-opt-row`);
        if (firstOpt) firstOpt.click();
        return;
      }
    }
    if ((e.key === 'Enter' || e.key === ' ') && t.matches && t.matches('article[data-act]')) { e.preventDefault(); t.click(); return; }
    if (e.key === 'Escape') {
      if (modalStack.length) {
        const top = modalStack[modalStack.length - 1];
        if (top === 'modal-confirm') resolveConfirm(false); else closeModal(top);
      } else if (chat.open) setChatOpen(false);
      else if (state.carousel.selected >= 0) carouselDeselect();
      hideSuggest(); closeMobileNav(); closeUserMenu();
      return;
    }
    if (e.key === 'Tab' && modalStack.length) {
      const m = document.getElementById(modalStack[modalStack.length - 1]), f = focusables(m);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || !m.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !m.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
      return;
    }
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && state.view === 'home' && !modalStack.length && !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) {
      carouselStep(e.key === 'ArrowRight' ? 1 : -1);
    }
  });

  /* Thay đổi giá trị: bộ lọc cửa hàng, form sản phẩm */
  document.addEventListener('change', e => {
    const t = e.target, kind = t.dataset && t.dataset.change;
    if (t.type === 'file' && t.dataset.imgfile) { onImageFileChosen(t); return; }
    if (t.id === 'pod-file-inp') { onPodFileChosen(t); return; }
    if (t.name === 'payment') { syncCheckoutSubmitArea(); updateQR(); return; }
    if (t.name === 'inlineAddrType') { state.inlineAddress.type = t.value; return; }
    if (t.name === 'afType') { state.addrModal.type = t.value; return; }
    if (kind === 'addr-book-pick') { state.addrBookModal.pickedId = t.value; renderAddressBookModal(); return; }
    if (kind === 'adm-user-tier') {
      (async () => {
        const u = getUser(t.dataset.id);
        if (!u?.tier || !requirePerm('user.manage')) { renderAdminUserRows(); return; }
        t.disabled = true;
        try { if (await setUserTier(u.id, t.value === '' ? null : Number(t.value))) renderAdmin(); }
        catch (err) { renderAdminUserRows(); showApiError(err); }
      })();
      return;
    }
    if (kind === 'adm-user-role') {
      (async () => {
        const uid = t.dataset.id, nextRole = t.value, u = getUser(uid);
        if (!u) return;
        if (!requirePerm('user.manage')) { t.value = u.role; return; }
        if (nextRole === u.role) return;
        const ok = await confirmDialog({
          title: 'Đổi vai trò thành ' + (ROLES[nextRole] || nextRole) + '?',
          message: `<b>${esc(u.name)}</b> sẽ chuyển từ <b>${esc(ROLES[u.role] || u.role)}</b> sang <b>${esc(ROLES[nextRole] || nextRole)}</b>. Các phiên đăng nhập cũ sẽ bị thu hồi.`,
          okText: 'Xác nhận', icon: 'fa-user-shield'
        });
        if (!ok) { t.value = u.role; return; }
        t.disabled = true;
        try {
          if (await setUserRole(uid, nextRole)) renderAdmin();
          else t.value = u.role;
        } catch (err) {
          t.value = u.role;
          showApiError(err);
        } finally {
          t.disabled = false;
        }
      })();
      return;
    }
    if (t.id === 'sortSel') { state.filters.sort = t.value; state.filters.limit = PAGE_SIZE; renderShop(); return; }
    if (t.id === 'admProdCat') { state.admin.prodCat = t.value; renderAdminProductRows(); return; }
    if (t.id === 'admHistoryType') { state.admin.historyType=t.value; loadAdminHistory(); return; }
    if (kind === 'vf-type') { syncVoucherFormTypeUI(); return; }
    if (!kind) return;
    if (kind === 'f-price') { state.filters.price = t.value; state.filters.limit = PAGE_SIZE; renderShop(); }
    else if (kind === 'f-brand') {
      const b = state.filters.brands, i = b.indexOf(t.value);
      if (t.checked && i < 0) b.push(t.value); else if (!t.checked && i >= 0) b.splice(i, 1);
      state.filters.limit = PAGE_SIZE; renderShop();
    } else if (kind === 'pf-cat') {
      if (t.id === 'pf-cat') {
        if (t.value === '__new__') { togglePfCategoryMode('new'); return; }
        state.formSubCustom = false;
        state.formSubNewVal = '';
        renderPfCategoryControls(t.value, '');
      } else if (t.id === 'pf-sub' && t.value === '__new__') {
        togglePfSubMode('new');
        return;
      }
      const cat = ($('#pf-cat') || {}).value || '';
      const sub = ($('#pf-sub') || {}).value || '';
      if ($('#pf-options') && !$('#pf-options').dataset.touched) $('#pf-options').value = defaultVariants(cat, sub).options.join(', ');
      renderFormVariantStocks();
    }
  });

  /* Nhập liệu: validate trực tiếp, lọc tìm kiếm Admin */
  document.addEventListener('focusin', e => {
    const t = e.target;
    if (t.classList && (t.classList.contains('qty-inp') || t.classList.contains('pf-vstock-inp')) && !t.disabled) {
      setTimeout(() => { try { t.select(); } catch {} }, 0);
    }
  });
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.classList && t.classList.contains('qty-inp')) { handleQtyTyping(t); return; }
    if (t.dataset && t.dataset.vstock === '1') { onVariantStockInput(t); return; }
    if (t.id === 'pf-cat-new') { state.formCatNewVal = t.value; setPErr('category', ''); return; }
    if (t.id === 'pf-sub' && (state.formSubCustom || state.formCatCustom)) { state.formSubNewVal = t.value; return; }
    if (t.id === 'pf-bulk-stock') { t.value = t.value.replace(/\D+/g, '').slice(0, 7); return; }
    if (t.id === 'f-phone' || t.id === 'r-phone' || t.id === 'p-phone' || t.id === 'af-phone') t.value = t.value.replace(/\D/g, '').slice(0, 10);
    if (t.id === 'rs-code') t.value = t.value.replace(/\D/g, '').slice(0, 6);
    if (t.dataset && t.dataset.addrSearch) {
      const ctxKey = t.dataset.addrSearch;
      getPickerCtx(ctxKey).pickerQ = t.value;
      updateRegionSearchListOnly(ctxKey);
      return;
    }
    if (t.id === 'af-street') { updateAddressModalPreview(); scheduleModalMapLocate(); if (t.classList.contains('is-invalid')) validateAfField('street'); }
    if (t.id === 'af-name' && t.classList.contains('is-invalid')) validateAfField('name');
    if (t.id === 'af-phone' && t.classList.contains('is-invalid')) validateAfField('phone');
    if (t.id === 'f-street') { syncInlineCheckoutAddress(); if (t.classList.contains('is-invalid')) setFieldError('address', ''); }
    if (t.id === 'f-address') { if (t.classList.contains('is-invalid')) setFieldError('address', ''); }
    if (t.id === 'apw-new') {
      t.dataset.interacted = '1';
      if (t.classList.contains('is-invalid') || t.getAttribute('aria-invalid') === 'true') validateAdminPwInput(true);
    }
    liveValidateAuth(t, 'input');
    if (t.id === 'l-id' || t.id === 'l-pass') { const er = $('#l-err'); if (er) er.textContent = ''; t.classList.remove('is-invalid'); }
    if (t.id === 'admUserQ') { state.admin.userQ = t.value; renderAdminUserRows(); }
    if (t.id === 'shipperQ') {
      state.shipper.q = t.value;
      renderShipperPortal();
      const inp = $('#shipperQ');
      if (inp) { inp.focus(); try { const l = inp.value.length; inp.setSelectionRange(l, l); } catch {} }
      return;
    }
    if (t.id && t.id.startsWith('f-') && VALIDATORS[t.id.slice(2)] && t.classList.contains('is-invalid')) validateField(t.id.slice(2));
    if (t.id === 'couponInput') { t.classList.remove('is-invalid'); const er = $('#couponErr'); if (er) er.textContent = ''; }
    if (t.id === 'admProdQ') { state.admin.prodQ = t.value; renderAdminProductRows(); }
    if (t.id === 'admVoucherQ') {
      state.admin.voucherQ = t.value;
      renderAdmin();
      const inp = $('#admVoucherQ');
      if (inp) { inp.focus(); try { const l = inp.value.length; inp.setSelectionRange(l, l); } catch {} }
      return;
    }
    if (t.id === 'pf-options') { t.dataset.touched = '1'; clearTimeout(window._pfVarT); window._pfVarT = setTimeout(renderFormVariantStocks, 180); }
    if (t.id === 'pf-colors') { clearTimeout(window._pfColorsT); window._pfColorsT = setTimeout(() => { renderFormImages(); renderFormVariantStocks(); }, 180); }
  });
  document.addEventListener('focusout', e => {
    const t = e.target;
    if (t.classList && t.classList.contains('qty-inp')) { commitQtyInput(t).catch(showApiError); return; }
    if (t.dataset && t.dataset.vstock === '1') { if (t.value.trim() === '') { t.value = '0'; onVariantStockInput(t); } return; }
    if (t.id === 'pf-options' || t.id === 'pf-colors') { renderFormImages(); renderFormVariantStocks(); }
    if (t.id && t.id.startsWith('f-') && VALIDATORS[t.id.slice(2)]) validateField(t.id.slice(2));
    if (t.id === 'af-name') validateAfField('name');
    if (t.id === 'af-phone') validateAfField('phone');
    if (t.id === 'af-street') { validateAfField('street'); locateAddressOnMap('modal', false).catch(() => {}); }
    if (t.id === 'apw-new' && t.dataset.interacted) validateAdminPwInput(true);
    liveValidateAuth(t, 'blur');
  });

  /* Gửi form */
  document.addEventListener('submit', async e => {
    const f = e.target;
    e.preventDefault();
    if (f.dataset.submitting) return;
    f.dataset.submitting = '1';
    const buttons = [...f.querySelectorAll('button[type="submit"]'), ...document.querySelectorAll(`button[form="${CSS.escape(f.id)}"]`)];
    const disabled = buttons.map(b => b.disabled); buttons.forEach(b => { b.disabled = true; });
    try {
      if (f.id === 'checkoutForm') await submitCheckout();
      else if (f.id === 'addressModalForm') await submitAddressModalForm();
      else if (f.id === 'addressBookForm') submitAddressBookModal();
      else if (f.id === 'adminPwForm') await submitAdminPasswordForm();
      else if (f.id === 'podForm') await submitShipperPodForm();
      else if (f.id === 'voucherForm') await submitVoucherForm();
      else if (f.id === 'paymentCfgForm') await submitAdminPaymentConfig();
      else if (f.id === 'prodForm') await saveProductForm();
      else if (f.id === 'loginForm') await submitLogin();
      else if (f.id === 'registerForm') await submitRegister();
      else if (f.id === 'profileForm') await submitProfile();
      else if (f.id === 'passwordForm') await submitPassword();
      else if (f.id === 'forgotForm') await submitForgot();
      else if (f.id === 'resetForm') await submitReset();
      else if (f.id === 'categoryForm') await submitCategoryForm();
      else if (f.id === 'brandForm') await submitBrandForm();
      else if (f.id === 'userForm') await submitUserForm();
      else if (f.id === 'reviewForm') await submitReview();
      else if (f.id === 'chatForm') submitChat();
      else if (f.id === 'aiForm') await submitAiForm();
    } catch (error) { showApiError(error); }
    finally { delete f.dataset.submitting; buttons.forEach((b,i) => { b.disabled = disabled[i]; }); }
  });

  /* Header: menu mobile, tìm kiếm */
  $('#menuBtn').addEventListener('click', () => {
    const nav = $('#mobileNav'), open = nav.classList.toggle('hidden') === false;
    $('#menuBtn').setAttribute('aria-expanded', String(open));
  });
  bindSearch($('#searchInput'), $('#searchSuggest'), $('#searchInputM'));
  bindSearch($('#searchInputM'), $('#searchSuggestM'), $('#searchInput'));
  $('#filterToggle').addEventListener('click', () => {
    const p = $('#filterPanel'), open = p.classList.toggle('hidden') === false;
    $('#filterToggle').setAttribute('aria-expanded', String(open));
  });
  $('#clearFilters').addEventListener('click', () => { state.filters = defaultFilters(); $('#searchInput').value = ''; $('#searchInputM').value = ''; renderShop(); });

  /* Vòng xoay: nút mũi tên, hover tạm dừng, vuốt */
  const stage = $('#cStage');
  $('#cPrev').addEventListener('click', () => carouselStep(-1));
  $('#cNext').addEventListener('click', () => carouselStep(1));
  stage.addEventListener('mouseenter', () => { state.carousel.hover = true; });
  stage.addEventListener('mouseleave', () => { state.carousel.hover = false; });
  stage.addEventListener('focusin', () => { state.carousel.hover = true; });
  stage.addEventListener('focusout', () => { state.carousel.hover = false; });
  let sx = null;
  stage.addEventListener('pointerdown', e => { sx = e.clientX; });
  stage.addEventListener('pointerup', e => {
    if (sx == null) return;
    const dx = e.clientX - sx; sx = null;
    if (Math.abs(dx) > 55) { swipedAt = Date.now(); carouselStep(dx < 0 ? 1 : -1); }
  });
  stage.addEventListener('pointercancel', () => { sx = null; });
  window.addEventListener('resize', debounce(carouselLayout, 80));
  window.addEventListener('hashchange', () => showView(routeFromHash()));
}
