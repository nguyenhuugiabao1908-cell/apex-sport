'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const pause = ms => new Promise(r => setTimeout(r, ms));
module.exports = async function browserTest({ base, directory, adminSeed }) {
  const port = await new Promise(resolve => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
  const chrome = spawn(process.env.CHROME_TEST_BIN || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=' + port, '--user-data-dir=' + path.join(directory, 'chrome'), 'about:blank'], { windowsHide: true, stdio: 'ignore' });
  let socket, spawnError; chrome.on('error', e => { spawnError = e; });
  const pending = new Map(), errors = []; let counter = 0;
  try {
    let page;
    for (let i = 0; i < 100; i++) {
      if (spawnError) throw spawnError;
      try { const pages = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json(); page = pages.find(p => p.type === 'page'); if (page) break; } catch { /* Chrome khởi động */ }
      await pause(100);
    }
    assert.ok(page, 'Chrome đã khởi động');
    socket = new WebSocket(page.webSocketDebuggerUrl); await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
    socket.addEventListener('message', e => {
      const m = JSON.parse(e.data);
      if (m.id && pending.has(m.id)) { const { resolve, reject, timer } = pending.get(m.id); pending.delete(m.id); clearTimeout(timer); if (m.error) reject(new Error(m.error.message)); else resolve(m.result); }
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    });
    const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++counter, timer = setTimeout(() => { pending.delete(id); reject(new Error('CDP timeout: ' + method)); }, 20000); pending.set(id, { resolve, reject, timer }); socket.send(JSON.stringify({ id, method, params })); });
    const evaluate = async expression => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    const wait = async (expression, label) => {
      for (let i = 0; i < 200; i++) { try { if (await evaluate(expression)) return; } catch { /* tài liệu đang tải */ } await pause(100); }
      throw new Error('Giao diện chưa đạt: ' + label + '; lỗi: ' + errors.join('\n') + '; thông báo: ' + await evaluate('document.getElementById("toasts")?.textContent'));
    };
    await send('Page.enable'); await send('Runtime.enable');
    await send('Page.navigate', { url: base + '/' });
    const initialized = 'typeof state!=="undefined" && state.products.length >=32 && !!document.querySelector("#userArea button")';
    await wait(initialized, 'khởi tạo dữ liệu MySQL');
    assert.ok(await evaluate(`document.querySelector('#homeGrid .price-box.is-promo')?.textContent.includes('Giá KM') && document.querySelector('#homeGrid .price-box.is-promo')?.textContent.includes('Giá gốc:')`), 'thẻ sản phẩm hiển thị rõ nhãn Giá KM và Giá gốc');
    await evaluate(`{ openAuthModal('register'); const form=document.getElementById('registerForm');
      for(const [k,v] of Object.entries({name:'ff',email:'nguyenhuugiabao1908@m.com',phone:'4343',password:'123',password2:'123'})) {
        const el=form.elements.namedItem(k); el.value=v;
      }
      form.requestSubmit(); }`);
    await wait(`document.getElementById('r-email').classList.contains('is-invalid') && document.querySelector('[data-aerr="email"]').textContent.length > 0`, 'chặn email @m.com và hiện lỗi đỏ');
    await evaluate(`{ const form=document.getElementById('registerForm');
      for(const [k,v] of Object.entries({name:'Khách Trình Duyệt',email:'browser@example.test',phone:'0909876543',password:'Browser-test-123',password2:'Browser-test-123'})) {
        const el=form.elements.namedItem(k); el.value=v; el.dispatchEvent(new Event('input',{bubbles:true}));
      } }`);
    await wait(`['r-name','r-email','r-phone','r-pass','r-pass2'].every(id => document.getElementById(id).classList.contains('is-valid') && !document.getElementById(id).classList.contains('is-invalid')) && Array.from(document.querySelectorAll('#registerForm [data-aerr]')).every(p => p.textContent === '')`, 'xóa chữ đỏ và hiện dấu tích xanh khi nhập đúng');
    await evaluate(`document.getElementById('registerForm').requestSubmit();`);
    await wait('state.user?.email==="browser@example.test"', 'đăng ký bằng form');
    await evaluate(`const p=state.products.find(p=>p.variants.some(v=>v.stock>=5)); openProductModal(p.id); document.querySelector('[data-act="pm-add"]').click();`);
    await wait('cartCount()===1', 'thêm sản phẩm bằng nút giỏ');
    await send('Page.reload'); await wait(initialized + ' && state.user?.email==="browser@example.test" && cartCount()===1', 'tải lại vẫn giữ tài khoản và giỏ');
    await evaluate(`{ const p2=state.products.filter(x=>x.stock>0)[1]; window.__buyNowPid=p2.id; window.__buyNowName=p2.name; openProductModal(p2.id); document.querySelector('[data-act="pm-buy"]').click(); }`);
    await wait('location.hash==="#checkout" && isBuyNowMode() && cartCount()===1 && !state.cart.some(l=>l.pid===window.__buyNowPid) && document.querySelectorAll("#cartItems h3").length===1 && document.querySelector("#cartItems h3").textContent.includes(window.__buyNowName)', 'Mua ngay chuyển thẳng sang thanh toán riêng, không tự cho vào giỏ hàng');
    await evaluate(`document.getElementById('f-address').value='88 Nguyễn Huệ, TP Hồ Chí Minh';document.getElementById('checkoutForm').requestSubmit();`);
    await wait('state.orders.length===1 && state.orders[0].items.length===1 && cartCount()===1 && document.getElementById("modal-success").classList.contains("open")', 'đặt đơn Mua ngay thành công mà vẫn giữ nguyên giỏ hàng cũ');
    await evaluate(`closeModal('modal-success');go('cart');`); await wait('state.view==="cart" && !isBuyNowMode() && cartCount()===1', 'mở trang giỏ vẫn còn nguyên sản phẩm cũ');
    await evaluate(`{ const qInp=document.querySelector('#cartItems .qty-inp'); qInp.value='3'; qInp.dispatchEvent(new Event('input',{bubbles:true})); qInp.dispatchEvent(new FocusEvent('focusout',{bubbles:true})); }`);
    await wait('cartCount()===3', 'nhập số lượng bằng bàn phím trong giỏ hàng');
    await evaluate(`document.getElementById('f-address').value='123 Đường Giao Hàng, TP Hồ Chí Minh';document.getElementById('checkoutForm').requestSubmit();`);
    await wait('state.orders.length===2 && state.orders[0].items[0].qty===3 && state.cart.length===0 && document.getElementById("modal-success").classList.contains("open")', 'đặt hàng từ giỏ với số lượng vừa gõ bàn phím');
    await evaluate(`closeModal('modal-success');state.account.tab='addresses';go('account');`);
    await wait('state.view==="account" && !!document.querySelector("[data-act=addr-open-form]")', 'trang sổ địa chỉ của khách');
    await evaluate(`openAddressFormModal(null);
      document.getElementById('af-name').value='Khách Trình Duyệt';
      document.getElementById('af-phone').value='0909876543';
      document.querySelector('[data-act="addr-toggle-picker"][data-ctx="modal"]').click();
      document.querySelector('[data-act="addr-pick-prov"][data-ctx="modal"][data-code="79"]').click();
      document.querySelector('[data-act="addr-pick-ward"][data-ctx="modal"]').click();
      document.getElementById('af-street').value='99 Nguyễn Huệ';
      document.getElementById('addressModalForm').requestSubmit();`);
    await wait('state.addrModal.mapShown===true && !document.getElementById("af-map-section").classList.contains("hidden") && document.getElementById("af-map-section").textContent.includes("Hoàng Sa, Trường Sa là của Việt Nam")', 'hiện bản đồ trỏ đúng địa chỉ trước khi lưu');
    await evaluate(`document.querySelector('[data-act="addr-map-setmode"][data-mode="satellite"]').click();`);
    await wait('state.addrModal.mapMode==="satellite" && document.querySelector(\'[data-act="addr-map-setmode"][data-mode="satellite"]\').getAttribute("aria-pressed")==="true"', 'chuyển sang chế độ Vệ tinh HD 2026');
    await evaluate(`document.querySelector('[data-act="addr-map-setmode"][data-mode="street"]').click();`);
    await wait('state.addrModal.mapMode==="street" && document.querySelector(\'[data-act="addr-map-setmode"][data-mode="street"]\').getAttribute("aria-pressed")==="true"', 'chuyển lại chế độ Đường phố');
    await evaluate(`document.getElementById('addressModalForm').requestSubmit();`);
    await wait('state.addresses.some(a=>a.street==="99 Nguyễn Huệ" && !a.isLegacy)', 'xác nhận vị trí bản đồ rồi lưu địa chỉ 2 cấp');
    await evaluate(`state.account.tab='orders';go('account');`); await wait('state.view==="account" && !!document.querySelector("[data-act=order-cancel]")', 'trang đơn của khách');
    await evaluate(`document.querySelector('[data-act="order-view"]').click();`); await wait('document.getElementById("modal-order").classList.contains("open")', 'chi tiết đơn từ API');
    await evaluate(`document.querySelector('#modal-order [data-act="order-cancel"]').click();`); await wait('document.getElementById("modal-confirm").classList.contains("open")', 'xác nhận hủy');
    await evaluate(`document.querySelector('[data-act="confirm-yes"]').click();`); await wait('state.orders[0].status==="Đã hủy"', 'hủy và hoàn kho');
    await evaluate(`document.querySelector('[data-act="logout"]').click();`);
    await wait('document.getElementById("modal-confirm").classList.contains("open")', 'hiện popup hỏi lại khi bấm đăng xuất');
    await evaluate(`document.querySelector('[data-act="confirm-no"]').click();`);
    await wait('!document.getElementById("modal-confirm").classList.contains("open") && state.user!==null', 'bấm Ở lại trên popup thì không đăng xuất');
    await evaluate(`document.querySelector('[data-act="logout"]').click();`);
    await wait('document.getElementById("modal-confirm").classList.contains("open")', 'mở lại popup xác nhận đăng xuất');
    await evaluate(`document.querySelector('[data-act="confirm-yes"]').click();`);
    await wait('state.user===null', 'xác nhận đăng xuất thành công');
    await evaluate(`openAuthModal('login');`);
    assert.equal(await evaluate(`document.getElementById('l-id').autocomplete + ':' + document.getElementById('l-pass').type + ':' + document.getElementById('l-pass').autocomplete`), 'username:password:current-password', 'giữ chuẩn tự động điền tài khoản và mật khẩu của trình duyệt');
    await evaluate(`document.getElementById('l-id').value=${JSON.stringify(adminSeed.username || adminSeed.email)};document.getElementById('l-pass').value=${JSON.stringify(adminSeed.password)};document.getElementById('loginForm').requestSubmit();`);
    await wait('state.user?.role==="admin"', 'đăng nhập Admin');
    await evaluate(`go('admin');`); await wait('!!document.getElementById("adminContent")', 'trang quản trị');
    await evaluate(`openProductForm(null);document.getElementById('pf-name').value='Sản phẩm từ trình duyệt';document.getElementById('pf-brand').value='Browser Brand';document.getElementById('pf-price').value='100000';document.getElementById('pf-stock').value='9';document.getElementById('pf-options').value='S, M, L';document.getElementById('pf-colors').value='Đỏ';document.getElementById('prodForm').requestSubmit();`);
    await wait('state.products.some(p=>p.name==="Sản phẩm từ trình duyệt" && p.rating>=4.6 && p.sold>=28)', 'thêm sản phẩm bằng form Admin tự có sao tốt và lượt bán vừa phải');
    await evaluate(`openProductForm(state.products.find(p=>p.name==='Sản phẩm từ trình duyệt').id);document.getElementById('pf-price').value='110000';document.getElementById('prodForm').requestSubmit();`);
    await wait('state.products.find(p=>p.name==="Sản phẩm từ trình duyệt")?.price===110000', 'sửa sản phẩm bằng form Admin');
    await send('Page.reload'); await wait(initialized + ' && state.user?.role==="admin" && state.products.some(p=>p.name==="Sản phẩm từ trình duyệt" && p.price===110000)', 'sản phẩm vẫn lưu sau tải lại');
    await evaluate(`go('admin');document.querySelector('[data-act="adm-tab"][data-tab="history"]').click();`);
    await wait('!!document.querySelector("#admHistoryRows details")','mở lịch sử trong Admin');
    await evaluate(`const filter=document.getElementById('admHistoryType');filter.value='products';filter.dispatchEvent(new Event('change',{bubbles:true}));`);
    await wait('document.querySelector("#admHistoryRows")?.textContent.includes("Sản phẩm từ trình duyệt") && document.querySelector("#admHistoryRows")?.textContent.includes("110.000")','lịch sử hiển thị giá cũ/mới');
    await evaluate(`document.querySelector('#admHistoryRows details').open=true;`);
    assert.ok(await evaluate('document.querySelector("#admHistoryRows").textContent.includes("100.000")'));
    await evaluate(`{ openProductForm(state.products.find(p=>p.name==='Sản phẩm từ trình duyệt').id);
      const setV=(opt,val)=>{ const i=document.querySelector('#pf-variant-stocks [data-vstock="1"][data-opt="'+opt+'"]'); i.value=String(val); i.dispatchEvent(new Event('input',{bubbles:true})); };
      setV('S',15); setV('M',4); setV('L',0); }`);
    assert.equal(await evaluate(`document.getElementById('pf-total-badge').textContent`), '19', 'tự cộng tổng tồn kho từ từng phân loại');
    await evaluate(`document.getElementById('prodForm').requestSubmit();`);
    await wait('JSON.stringify(state.products.find(p=>p.name==="Sản phẩm từ trình duyệt")?.variants.map(v=>v.stock))==="[15,4,0]" && state.products.find(p=>p.name==="Sản phẩm từ trình duyệt")?.stock===19', 'lưu tồn kho riêng cho từng phân loại vào MySQL');
    await evaluate(`{ openProductForm(null); document.querySelector('[data-act="pf-cat-mode"][data-mode="new"]').click();
      document.getElementById('pf-cat-new').value='Đồ bơi thể thao';
      document.getElementById('pf-cat-new').dispatchEvent(new Event('input',{bubbles:true}));
      document.getElementById('pf-name').value='Kính bơi tráng gương';
      document.getElementById('pf-brand').value='Speedo';
      document.getElementById('pf-price').value='450000';
      document.getElementById('pf-stock').value='15';
      document.getElementById('prodForm').requestSubmit(); }`);
    await wait('Object.values(CATEGORIES).some(c=>c.name==="Đồ bơi thể thao") && state.products.some(p=>p.name==="Kính bơi tráng gương" && p.rating>=4.6 && p.sold>=28)', 'thêm danh mục mới trực tiếp trong form sản phẩm như thương hiệu');
    assert.equal(await evaluate('!!document.querySelector("[data-act=adm-tab][data-tab=permissions], [data-act=adm-reset]")'), false, 'đã bỏ mục Phân quyền và Tải lại dữ liệu MySQL');
    await evaluate(`document.querySelector('[data-act="adm-tab"][data-tab="vouchers"]').click();`);
    await wait('!!document.querySelector("[data-act=adm-voucher-add]")', 'mở tab Kho Voucher trong Admin');
    await evaluate(`document.querySelector('[data-act="adm-voucher-add"]').click();`);
    await wait('document.getElementById("modal-voucher").classList.contains("open")', 'mở form tạo Voucher mới');
    await evaluate(`{
      document.getElementById('vf-code').value='UIPUB40K';
      document.querySelector('input[name="vfVisibility"][value="public"]').checked=true;
      const sel=document.getElementById('vf-type'); sel.value='fixed'; sel.dispatchEvent(new Event('change',{bubbles:true}));
      document.getElementById('vf-val').value='40000';
      document.getElementById('vf-min').value='100000';
      document.getElementById('voucherForm').requestSubmit();
    }`);
    await wait('!document.getElementById("modal-voucher").classList.contains("open") && state.adminVouchers.some(v=>v.code==="UIPUB40K" && v.isPublic===true)', 'tạo Voucher công khai UIPUB40K');
    await evaluate(`document.querySelector('[data-act="adm-voucher-add"]').click();`);
    await wait('document.getElementById("modal-voucher").classList.contains("open")', 'mở form tạo Voucher bí mật');
    await evaluate(`{
      document.getElementById('vf-code').value='UISEC80K';
      document.querySelector('input[name="vfVisibility"][value="secret"]').checked=true;
      const sel=document.getElementById('vf-type'); sel.value='fixed'; sel.dispatchEvent(new Event('change',{bubbles:true}));
      document.getElementById('vf-val').value='80000';
      document.getElementById('vf-min').value='100000';
      document.getElementById('voucherForm').requestSubmit();
    }`);
    await wait('!document.getElementById("modal-voucher").classList.contains("open") && state.adminVouchers.some(v=>v.code==="UISEC80K" && v.isPublic===false)', 'tạo Voucher bí mật UISEC80K');
    await evaluate(`document.querySelector('[data-act="adm-tab"][data-tab="users"]').click();`);
    await wait('!!document.querySelector("select[data-change=adm-user-role]")', 'menu cuộn chọn quyền người dùng');
    await evaluate(`{ const sel=document.querySelector('select[data-change="adm-user-role"][data-id="u_demo"]'); sel.value='staff'; sel.dispatchEvent(new Event('change',{bubbles:true})); }`);
    await wait('document.getElementById("modal-confirm").classList.contains("open")', 'xác nhận đổi vai trò qua menu cuộn');
    await evaluate(`document.querySelector('[data-act="confirm-no"]').click();`);
    assert.equal(await evaluate(`document.querySelector('select[data-change="adm-user-role"][data-id="u_demo"]').value`), 'user', 'hủy xác nhận trả lại vai trò cũ');
    await evaluate(`{ const sel=document.querySelector('select[data-change="adm-user-role"][data-id="u_demo"]'); sel.value='staff'; sel.dispatchEvent(new Event('change',{bubbles:true})); }`);
    await wait('document.getElementById("modal-confirm").classList.contains("open")', 'mở lại xác nhận đổi vai trò');
    await evaluate(`document.querySelector('[data-act="confirm-yes"]').click();`);
    await wait('state.users.find(u=>u.id==="u_demo")?.role==="staff"', 'cập nhật vai trò qua menu cuộn thành công');
    await evaluate(`{ const sel=document.querySelector('select[data-change="adm-user-role"][data-id="u_demo"]'); sel.value='user'; sel.dispatchEvent(new Event('change',{bubbles:true})); }`);
    await wait('document.getElementById("modal-confirm").classList.contains("open")', 'xác nhận trả lại vai trò khách hàng');
    await evaluate(`document.querySelector('[data-act="confirm-yes"]').click();`);
    await wait('state.users.find(u=>u.id==="u_demo")?.role==="user"', 'trả lại vai trò khách hàng thành công');
    await evaluate(`document.querySelector('[data-act="adm-user-pw"][data-id="u_demo"]').click();`);
    await wait('document.getElementById("modal-admin-pw").classList.contains("open")', 'mở hộp thoại Admin đổi mật khẩu');
    await evaluate(`document.getElementById('apw-new').value='NewDemoPass@2026'; document.getElementById('adminPwForm').requestSubmit();`);
    await wait('!document.getElementById("modal-admin-pw").classList.contains("open")', 'Admin lưu mật khẩu mới không cần mật khẩu cũ');
    await evaluate(`document.querySelector('[data-act="logout"]').click();`);
    await wait('document.getElementById("modal-confirm").classList.contains("open")', 'popup xác nhận đăng xuất Admin');
    await evaluate(`document.querySelector('[data-act="confirm-yes"]').click();`);
    await wait('state.user===null','đăng xuất Admin để kiểm tra mật khẩu mới');
    await evaluate(`openAuthModal('login');document.getElementById('l-id').value='user';document.getElementById('l-pass').value='NewDemoPass@2026';document.getElementById('loginForm').requestSubmit();`);
    await wait('state.user?.id==="u_demo"','đăng nhập bằng mật khẩu mới do Admin đặt');
    await evaluate(`go('home');`);
    await wait('document.getElementById("homeCoupons").textContent.includes("UIPUB40K") && !document.getElementById("homeCoupons").textContent.includes("UISEC80K")', 'mục Mã ưu đãi dành cho bạn hiện hết voucher công khai và ẩn voucher bí mật');
    await evaluate(`(async () => {
      const p = state.products.find(x => x.price >= 150000 && x.variants.some(v => v.stock >= 5));
      const v = p.variants.find(vr => vr.stock >= 5);
      startBuyNow(p.id, { option: v.option, color: v.color, qty: 1 });
      goCheckoutBuyNow();
    })()`);
    await wait('!!document.querySelector("[data-act=coupon-quick-apply][data-code=UIPUB40K]")', 'chip chọn nhanh voucher công khai ở bước Thanh toán');
    await evaluate(`document.querySelector('[data-act="coupon-quick-apply"][data-code="UIPUB40K"]').click();`);
    await wait('activeCheckoutCoupon()==="UIPUB40K"', 'áp nhanh voucher UIPUB40K thành công');
    await evaluate(`document.getElementById('f-email').value='user@apexsport.vn'; document.getElementById('checkoutForm').requestSubmit();`);
    await wait('document.getElementById("modal-success").classList.contains("open") && !COUPONS.UIPUB40K', 'đặt hàng thành công và voucher tự biến mất khỏi kho của tài khoản u_demo');
    await evaluate(`closeModal('modal-success'); go('home');`);
    await wait('!document.getElementById("homeCoupons").textContent.includes("UIPUB40K")', 'trang chủ của u_demo không còn hiện mã UIPUB40K đã dùng');

    // Kiểm thử giao diện VietQR Vietcombank: nhận tiền cái là tự động tạo đơn và bật luôn Thanh toán thành công (không cần bấm Đặt hàng)
    await evaluate(`{
      const p = state.products.find(x => x.price >= 150000 && x.variants.some(v => v.stock >= 5));
      const v = p.variants.find(vr => vr.stock >= 5);
      startBuyNow(p.id, { option: v.option, color: v.color, qty: 1 });
      goCheckoutBuyNow();
    }`);
    await evaluate(`{
      document.getElementById('f-email').value = 'user@apexsport.vn';
      const qrRadio = document.querySelector('input[name="payment"][value="QR"]');
      qrRadio.checked = true;
      qrRadio.dispatchEvent(new Event('change', { bubbles: true }));
    }`);
    await wait('Boolean(state.qrSession?.orderCode) && document.getElementById("qrPanel").textContent.includes("1055594063") && document.getElementById("qrPanel").textContent.includes("NGUYEN HUU GIA BAO") && !!document.getElementById("qrAutoWaitBox")', 'hiện VietQR Vietcombank kèm mã đơn và trạng thái tự động chờ quét');
    await evaluate(`document.querySelector('[data-act="qr-simulate-pay"]').click();`);
    await wait('document.getElementById("modal-success").classList.contains("open") && document.getElementById("modal-success").textContent.includes("Thanh toán thành công!") && state.orders[0]?.paymentStatus==="paid"', 'nhận tiền QR cái là tự động lưu đơn và hiện ngay popup Thanh toán thành công không cần nhấn Đặt hàng');
    await evaluate(`closeModal('modal-success');`);

    // Kiểm thử nút đưa về Đang thanh toán 10 phút -> hết 10 phút tự biến mất
    await evaluate(`{
      const p = state.products.find(x => x.price >= 150000 && x.variants.some(v => v.stock >= 5));
      const v = p.variants.find(vr => vr.stock >= 5);
      startBuyNow(p.id, { option: v.option, color: v.color, qty: 1 });
      goCheckoutBuyNow();
      const qrRadio = document.querySelector('input[name="payment"][value="QR"]');
      qrRadio.checked = true;
      qrRadio.dispatchEvent(new Event('change', { bubbles: true }));
    }`);
    await wait('Boolean(state.qrSession?.orderCode) && !!document.querySelector("[data-act=checkout-hold-qr]")', 'nút đưa về Đang thanh toán 10 phút sẵn sàng');
    await evaluate(`document.getElementById('f-email').value='user@apexsport.vn'; document.querySelector('[data-act="checkout-hold-qr"]').click();`);
    await wait('document.getElementById("modal-qr-order").classList.contains("open") && state.orders.some(o=>o.awaitingPayment===true && o.status==="Đang thanh toán")', 'đơn hàng chuyển sang Đang thanh toán đếm ngược 10 phút');
    await evaluate(`sessionStorage.setItem('__expQrOrderId', state.qrModalOrderId); document.querySelector('[data-act="order-sim-expire-10m"]').click();`);
    await wait('!document.getElementById("modal-qr-order").classList.contains("open") && !state.orders.some(o=>o.id===sessionStorage.getItem("__expQrOrderId"))', 'quá 10 phút chưa thanh toán thì đơn hàng tự động biến mất');
    await evaluate(`document.querySelector('[data-act="logout"]').click();`);
    await wait('document.getElementById("modal-confirm").classList.contains("open")', 'popup xác nhận đăng xuất u_demo');
    await evaluate(`document.querySelector('[data-act="confirm-yes"]').click();`);
    await wait('state.user===null','đăng xuất u_demo để kiểm tra nhân viên');
    await evaluate(`openAuthModal('login');document.getElementById('l-id').value='nhanvien';document.getElementById('l-pass').value='NhanVien@2026';document.getElementById('loginForm').requestSubmit();`);
    await wait('state.user?.role==="staff"','đăng nhập nhân viên');
    await evaluate(`go('admin');`);await wait('!!document.querySelector("[data-act=adm-order-filter]")','nhân viên vào quản lý đơn');
    assert.ok(await evaluate('!!document.querySelector(".order-inspect-btn .fa-magnifying-glass") && !document.querySelector("#adminContent table [data-act=adm-order-next]") && !document.getElementById("adminContent").textContent.includes("Bấm biểu tượng kính lúp")'), 'bảng ngoài chỉ gọn 1 nút kính lúp, không có dòng hướng dẫn thừa');
    await evaluate(`document.querySelector('.order-inspect-btn').click();`);
    await wait('document.getElementById("modal-order").classList.contains("open")', 'bấm kính lúp mở chi tiết đơn hàng để xem và đổi trạng thái');
    await evaluate(`(async () => {
      const pendingOrder = state.orders.find(o => o.status === 'Chờ xác nhận');
      sessionStorage.setItem('__testShipOrderId', pendingOrder.id);
      await openOrderDetail(pendingOrder.id);
    })()`);
    await wait('!!document.querySelector("#modal-order [data-act=adm-order-next]") && document.getElementById("modal-order").textContent.includes("Xác nhận đơn hàng")', 'nút Xác nhận đơn hàng trong chi tiết đơn');
    await evaluate(`document.querySelector('#modal-order [data-act="adm-order-next"]').click();`);
    await wait('state.orders.find(o=>o.id===sessionStorage.getItem("__testShipOrderId"))?.status==="Đang chuẩn bị hàng" && document.getElementById("modal-order").textContent.includes("Bàn giao vận chuyển")', 'chuyển sang Đang chuẩn bị hàng');
    await evaluate(`document.querySelector('#modal-order [data-act="adm-order-next"]').click();`);
    await wait('state.orders.find(o=>o.id===sessionStorage.getItem("__testShipOrderId"))?.status==="Đã bàn giao vận chuyển"', 'bàn giao đơn cho Shipper');
    await evaluate(`closeModal('modal-order');`);
    assert.equal(await evaluate('!!document.querySelector("[data-act=adm-tab][data-tab=users], [data-act=adm-tab][data-tab=history], [data-act=adm-tab][data-tab=permissions], [data-act=adm-tab][data-tab=overview]")'),false);
    await evaluate(`document.querySelector('[data-act="adm-tab"][data-tab="products"]').click();`);
    assert.equal(await evaluate('!!document.querySelector("[data-act=adm-add], [data-act=adm-edit], [data-act=adm-del]")'),false);
    assert.equal(await evaluate('document.getElementById("cartBtn").classList.contains("hidden")'),true);
    await evaluate(`state.admin.tab='users';renderAdmin();`);
    assert.equal(await evaluate('state.admin.tab'), 'orders');
    await send('Page.reload');await wait(initialized+' && state.user?.role==="staff"','nhân viên tải lại vẫn giữ phiên và quyền');
    assert.equal(await evaluate('can("cart.use")'), false);

    // Kiểm thử giao diện Trạm Shipper: nhận đơn -> tạo ảnh chụp POD -> giả lập qua 24h tự động thành Đã giao
    await evaluate(`document.querySelector('[data-act="logout"]').click();`);
    await wait('document.getElementById("modal-confirm").classList.contains("open")', 'popup xác nhận đăng xuất nhân viên');
    await evaluate(`document.querySelector('[data-act="confirm-yes"]').click();`);
    await wait('state.user===null', 'đăng xuất nhân viên');
    await evaluate(`openAuthModal('login');document.getElementById('l-id').value='shipper';document.getElementById('l-pass').value='Shipper@2026';document.getElementById('loginForm').requestSubmit();`);
    await wait('state.user?.role==="shipper"', 'đăng nhập tài khoản Shipper');
    await evaluate(`go('admin');`);
    await wait('!!document.getElementById("shipperOrderList") && !!document.querySelector("[data-act=shipper-pickup]")', 'mở Trạm giao hàng SPX của Shipper');
    await evaluate(`document.querySelector('[data-act="shipper-pickup"][data-id="' + sessionStorage.getItem('__testShipOrderId') + '"]').click();`);
    await wait('state.orders.find(o=>o.id===sessionStorage.getItem("__testShipOrderId"))?.status==="Đang giao" && !!document.querySelector("[data-act=shipper-open-pod]")', 'Shipper nhận kiện chuyển sang Đang giao');
    await evaluate(`document.querySelector('[data-act="shipper-open-pod"][data-id="' + sessionStorage.getItem('__testShipOrderId') + '"]').click();`);
    await wait('document.getElementById("modal-pod").classList.contains("open")', 'mở hộp thoại tải ảnh xác nhận giao hàng POD');
    await evaluate(`document.querySelector('[data-act="pod-demo-photo"]').click();`);
    await wait('Boolean(state.podModal.proofImage)', 'tạo ảnh chụp kiện hàng mẫu');
    await evaluate(`document.getElementById('podForm').requestSubmit();`);
    await wait('!document.getElementById("modal-pod").classList.contains("open") && state.orders.find(o=>o.id===sessionStorage.getItem("__testShipOrderId"))?.shipperDelivered===true', 'lưu ảnh POD và bắt đầu đếm ngược 24h');
    await evaluate(`document.querySelector('[data-act="order-sim-24h"][data-id="' + sessionStorage.getItem('__testShipOrderId') + '"]').click();`);
    await wait('state.orders.find(o=>o.id===sessionStorage.getItem("__testShipOrderId"))?.status==="Đã giao"', 'sau 24h tự động chuyển sang Đã giao');
    assert.deepEqual(errors, [], 'Không có lỗi JavaScript chưa xử lý');
    await send('Browser.close').catch(() => {});
  } finally {
    if (socket) socket.close();
    for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new Error('Chrome đã đóng')); }
    for (let i = 0; i < 50 && chrome.exitCode === null; i++) await pause(100);
    if (chrome.exitCode === null) chrome.kill();
  }
};
