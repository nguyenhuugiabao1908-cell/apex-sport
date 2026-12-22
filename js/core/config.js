'use strict';
/* config.js
   Hằng số, mã giảm giá, danh mục, khoảng giá. */

/* =====================================================================
   1. HẰNG SỐ GIAO DIỆN
   ===================================================================== */
const MIN_PASSWORD = 6;
const ROLES = {
  admin: 'Quản trị viên',
  staff: 'Nhân viên bán hàng',
  shipper: 'Nhân viên giao hàng',
  user: 'Khách hàng'
};

/* Phân quyền theo vai trò (khách chưa đăng nhập = 'guest').
   Dữ liệu thực được nạp từ role_permissions qua /api/bootstrap. Backend kiểm tra quyền trước khi ghi. */
const PERMISSIONS = {};
const SHIP_FEE = 30000;
const FREE_SHIP_FROM = 500000;
const PAGE_SIZE = 12;
/* Công cụ chỉ dùng khi trình diễn/kiểm thử (tạo ảnh giao hàng mẫu, tua nhanh 24h/10 phút).
   Để false khi bán hàng thật; đặt true nếu muốn bật lại. Nút giả lập chuyển tiền QR luôn được giữ. */
const DEMO_TOOLS = false;
const ROUTES = ['home', 'shop', 'cart', 'account', 'admin'];
const STATUSES = [
  'Đang thanh toán',
  'Chờ xác nhận',
  'Đang chuẩn bị hàng',
  'Đã bàn giao vận chuyển',
  'Đang giao',
  'Đã giao',
  'Đã hủy'
];

// Dữ liệu quyền và mã giảm giá chỉ nạp từ MySQL qua /api/bootstrap.
const COUPONS = {};

const CATEGORIES = {
  giay:    { name: 'Giày thể thao',     icon: 'fa-shoe-prints',   subs: {}, desc: 'Chạy bộ, tập luyện, sneaker' },
  quanao:  { name: 'Quần áo tập luyện', icon: 'fa-shirt',         subs: {}, desc: 'Áo, quần, hoodie, legging' },
  dungcu:  { name: 'Dụng cụ thể thao',  icon: 'fa-dumbbell',      subs: { ta: 'Tạ', vot: 'Vợt', bong: 'Bóng', khac: 'Khác' }, desc: 'Tạ, vợt, bóng, thảm yoga' },
  phukien: { name: 'Phụ kiện',          icon: 'fa-bag-shopping',  subs: { balo: 'Balo', binh: 'Bình nước', bang: 'Băng cổ tay', khac: 'Khác' }, desc: 'Balo, bình nước, băng cổ tay' }
};

const PRICE_RANGES = [
  { id: 'all',   label: 'Tất cả mức giá',   min: 0,       max: Infinity },
  { id: 'r1',    label: 'Dưới 500.000₫',    min: 0,       max: 500000 },
  { id: 'r2',    label: '500.000₫ - 1 triệu', min: 500000,  max: 1000000 },
  { id: 'r3',    label: '1 - 2 triệu',      min: 1000000, max: 2000000 },
  { id: 'r4',    label: 'Trên 2 triệu',     min: 2000000, max: Infinity }
];
