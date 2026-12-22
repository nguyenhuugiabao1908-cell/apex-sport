'use strict';
/* state.js
   Đối tượng state duy nhất của ứng dụng. */

/* =====================================================================
   2. TRẠNG THÁI ỨNG DỤNG (STATE DUY NHẤT)
   ===================================================================== */
const state = {
  products: [],
  cart: [],            // [{ key, pid, option, color, qty }]
  buyNow: null,        // { pid, option, color, qty, coupon } — thanh toán Mua ngay độc lập, không thêm vào giỏ
  orders: [],
  coupon: null,        // mã giảm giá đang áp dụng
  view: 'home',
  filters: { cat: 'all', sub: 'all', price: 'all', brands: [], sort: 'default', q: '', limit: PAGE_SIZE },
  users: [],
  tiers: [],           // danh sách hạng khách hàng
  tierEditable: false, // true khi database đã có cột tier_override
  shippers: [],        // danh sách tài khoản Shipper đang hoạt động để Shop phân công
  adminVouchers: [],   // kho voucher đầy đủ (công khai + bí mật) dành cho Admin
  catalog: null,       // danh mục và thương hiệu đầy đủ (Admin)
  adminReviews: [],    // đánh giá sản phẩm (Admin)
  reviewsReady: false, // true khi database đã có bảng product_reviews
  crudId: null,        // id đang sửa trong hộp thoại thêm/sửa (null = thêm mới)
  paymentBank: null,   // thông tin ngân hàng VietQR của chủ shop
  qrSession: null,     // phiên mã đơn VietQR tại bước Checkout { orderCode, amount, paid, qrUrl, ... }
  qrModalOrderId: null,// id đơn hàng đang mở hộp thoại chờ thanh toán 10 phút
  user: null,          // tài khoản đang đăng nhập (null = khách)
  tier: null,          // hạng khách hàng { name, percent, spent, next }
  addresses: [],       // sổ địa chỉ giao hàng của tài khoản hiện tại
  selectedAddressId: null, // địa chỉ đang chọn tại bước Thanh toán
  inlineAddress: { provinceCode: '', wardCode: '', street: '', type: 'home', pickerOpen: false, pickerTab: 'province', pickerQ: '', legacyOpen: false },
  addrModal: { editingId: null, name: '', phone: '', provinceCode: '', wardCode: '', street: '', type: 'home', isDefault: false, lockDefault: false, pickerOpen: false, pickerTab: 'province', pickerQ: '', legacyOpen: false, legacyInput: '', legacyNote: '', candidates: [] },
  addrBookModal: { pickedId: null },
  authAfter: null,     // hàm chạy sau khi đăng nhập thành công
  account: { tab: 'profile' },
  admin: { tab: 'overview', chartRange: 'week',prodQ: '', prodCat: 'all', orderStatus: 'all', userQ: '', voucherFilter: 'all', voucherQ: '' },
  shipper: { filter: 'all', q: '' },
  podModal: { orderId: null, proofImage: '', note: '' },
  voucherModal: { editingId: null },
  modal: { pid: null, option: '', color: '', qty: 1 },
  editingId: null,     // id sản phẩm đang sửa ở Admin (null = thêm mới)
  formImages: { main: '', colors: {} },   // ảnh đang chỉnh trong form sản phẩm (Admin)
  formVariantStocks: {},                  // tồn kho riêng từng phân loại "opt||col" -> số lượng (Admin)
  formCatCustom: false,                   // đang nhập danh mục mới trong form sản phẩm
  formSubCustom: false,                   // đang nhập nhóm con mới trong form sản phẩm
  carousel: { items: [], els: [], rot: 0, target: 0, selected: -1, hover: false, opt: {}, color: {} }
};
