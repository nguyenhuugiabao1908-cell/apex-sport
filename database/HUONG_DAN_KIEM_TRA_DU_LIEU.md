# Hướng dẫn kiểm tra dữ liệu APEX SPORT

> Một số số liệu bên dưới viết trước khi có shipper, sổ địa chỉ và hạng khách hàng. Số liệu mới nhất: [BAO_CAO.md](BAO_CAO.md).

Đối chiếu với `01_schema.sql` và các service backend hiện tại. Database gồm **23 bảng và 2 view** (21 bảng trong `01_schema.sql`, thêm `user_addresses` và `product_reviews` từ bản nâng cấp 06 và 11). Tài liệu này chỉ hướng dẫn đọc dữ liệu, không thay đổi database.

Để xem **giá cũ → giá mới**, người sửa và thời điểm, mở bảng `audit_logs` hoặc tab **Lịch sử thay đổi** trong Admin. Chi tiết: [LICH_SU_THAY_DOI.md](LICH_SU_THAY_DOI.md). Bảng nghiệp vụ như `products` vẫn giữ giá trị hiện tại.

Vai trò bổ sung `staff` là Nhân viên bán hàng, chỉ tra cứu sản phẩm và xử lý đơn; không mua hàng, sửa sản phẩm hoặc quản lý tài khoản. Kiểm tra `users.role_code`, `role_permissions` và lịch sử xử lý đơn. Xem bảng quyền cập nhật tại [PHAN_QUYEN.md](PHAN_QUYEN.md); các mô tả Admin xử lý đơn bên dưới cũng áp dụng cho nhân viên.

## Cách xem trong Workbench

1. Chạy `START_WEBSITE.cmd`, dùng website tại http://127.0.0.1:3000/.
2. Mở kết nối MySQL trong Workbench → Schemas → apex_sport → Tables.
3. Nhấp phải bảng → Select Rows - Limit 1000. Sau mỗi thao tác website, chạy lại SELECT để thấy dữ liệu mới.
4. Để xem bảng chi tiết, lấy `id` từ bảng cha rồi lọc theo `product_id`, `user_id`, `cart_id` hoặc `order_id`. `id` nội bộ khác `public_code` và `order_code` hiển thị.

## Chức năng của toàn bộ bảng

| Bảng | Lưu gì? | Khi nào kiểm tra? | Cột cần xem |
|---|---|---|---|
| `roles` | Các vai trò guest, user, admin | Xem danh sách loại vai trò; chưa có màn hình CRUD vai trò | `code`, `name` |
| `permissions` | Danh sách quyền nghiệp vụ | Tra mã quyền; chưa có màn hình CRUD quyền | `code`, `name` |
| `role_permissions` | Vai trò được phép thực hiện quyền nào | Đối chiếu phân quyền; đổi vai trò một tài khoản không sửa bảng này | `role_code`, `permission_code` |
| `users` | Tài khoản, hồ sơ, vai trò, trạng thái và mật khẩu băm | Đăng ký, sửa hồ sơ, đổi mật khẩu, cấp quyền, khóa/mở khóa, xóa tài khoản | `id`, `public_code`, `full_name`, `email`, `phone`, `default_address`, `role_code`, `status`, `updated_at` |
| `user_sessions` | Phiên đăng nhập và thời hạn/thu hồi | Đăng nhập tạo phiên; đăng xuất thu hồi; thay đổi quyền/khóa/xóa tài khoản thu hồi phiên | `id`, `user_id`, `created_at`, `expires_at`, `revoked_at` |
| `password_reset_tokens` | Yêu cầu khôi phục mật khẩu, mã băm, số lần sai và thời hạn | Xin mã, nhập sai mã, đặt lại mật khẩu | `id`, `user_id`, `attempts`, `created_at`, `expires_at`, `used_at` |
| `categories` | Danh mục và danh mục con | Kiểm tra sản phẩm thuộc nhóm nào; Admin thêm/sửa/xóa ở tab **Danh mục & Thương hiệu** | `id`, `parent_id`, `code`, `name`, `is_active` |
| `brands` | Thương hiệu | Admin thêm/sửa/xóa ở tab **Danh mục & Thương hiệu**; thêm/sửa sản phẩm với thương hiệu mới cũng tạo thương hiệu nếu chưa có; đổi thương hiệu sẽ đổi liên kết sản phẩm | `id`, `name`, `is_active` |
| `products` | Thông tin chung sản phẩm: tên, mô tả, giá, ảnh chính, nổi bật, số bán, trạng thái | Thêm/sửa/xóa sản phẩm | `id`, `public_code`, `name`, `category_id`, `brand_id`, `price`, `old_price`, `main_image_url`, `featured`, `sold_count`, `status`, `updated_at` |
| `product_options` | Size/quy cách như 39, XL, 10kg | Sửa danh sách size/quy cách trong form sản phẩm | `id`, `product_id`, `value`, `sort_order` |
| `product_colors` | Màu và đường dẫn ảnh riêng từng màu | Sửa màu/ảnh theo màu của sản phẩm | `id`, `product_id`, `name`, `image_url`, `sort_order` |
| `product_variants` | SKU, tổ hợp size–màu và tồn kho từng tổ hợp | Sửa tồn/size/màu; đặt hàng trừ kho; hủy đơn hoàn kho | `id`, `product_id`, `option_id`, `color_id`, `sku`, `stock`, `is_active` |
| `coupons` | Định nghĩa mã giảm giá, loại giảm, điều kiện và hiệu lực | Kiểm tra tại sao mã áp dụng được/không được; Admin thêm/sửa/xóa ở tab **Kho Voucher** | `code`, `discount_type`, `value`, `min_order_amount`, `starts_at`, `expires_at`, `is_active` |
| `carts` | Giỏ của tài khoản hoặc khách và mã giảm giá đang chọn | Kiểm tra chủ giỏ, áp/bỏ mã; giỏ rỗng vẫn có thể tồn tại | `id`, `user_id`, `coupon_id`, `expires_at` |
| `cart_items` | Các SKU trong giỏ và số lượng | Thêm giỏ, tăng/giảm số lượng, xóa dòng, xóa giỏ; đặt hàng thành công xóa các dòng đã mua | `id`, `cart_id`, `variant_id`, `quantity`, `updated_at` |
| `orders` | Phần chung đơn: người nhận, địa chỉ, tổng tiền và trạng thái | Đặt hàng, duyệt giao, hoàn thành, hủy đơn | `id`, `order_code`, `user_id`, `status`, `subtotal`, `discount_amount`, `shipping_fee`, `total_amount`, `cancelled_at`, `completed_at` |
| `order_items` | Sản phẩm/SKU, tên, size, màu, giá và số lượng tại thời điểm đặt | Xem từng sản phẩm của một đơn; dữ liệu là bản sao lịch sử, không đổi theo giá/tên sản phẩm hiện tại | `order_id`, `variant_id`, `product_code`, `product_name`, `option_value`, `color_name`, `unit_price`, `quantity`, `line_total` |
| `payments` | Phương thức, số tiền và trạng thái thanh toán của đơn | Kiểm tra COD/QR và số tiền thanh toán | `order_id`, `method`, `status`, `amount`, `paid_at`, `refunded_at` |
| `order_status_history` | Lịch sử chuyển trạng thái đơn, người thực hiện | Tạo đơn, duyệt giao, hoàn thành, hủy đơn | `order_id`, `changed_by`, `from_status`, `to_status`, `note`, `created_at` |
| `inventory_movements` | Lịch sử tăng/giảm tồn SKU | Khởi tạo tồn, điều chỉnh tồn, bán hàng, hủy đơn | `variant_id`, `order_id`, `changed_by`, `movement_type`, `quantity_delta`, `stock_after`, `note`, `created_at` |
| `audit_logs` | Nhật ký thay đổi nghiệp vụ website, dữ liệu trước/sau và người thực hiện | Tra lịch sử sửa giá, thêm/sửa/xóa sản phẩm/tài khoản, thay đổi giỏ/đơn từ khi bật chức năng | `actor_name`, `action`, `entity_type`, `entity_id`, `entity_label`, `changes`, `before_data`, `after_data`, `created_at` |
| `user_addresses` | Sổ địa chỉ giao hàng của từng tài khoản (tỉnh, phường/xã, địa chỉ cụ thể, mặc định) | Thêm/sửa/xóa địa chỉ, đặt mặc định ở trang Tài khoản | `id`, `user_id`, `full_address`, `address_type`, `is_default` |
| `product_reviews` | Điểm sao (1–5) và nhận xét của khách cho sản phẩm; Admin có thể ẩn | Khách đã nhận hàng viết/sửa/xóa đánh giá; Admin ẩn hoặc xóa | `id`, `product_id`, `user_id`, `rating`, `comment`, `status` |

## Tra nhanh theo thao tác website

| Thao tác | Bảng chính | Bảng liên quan / kết quả |
|---|---|---|
| Đăng ký khách hàng | `users` | Tạo `user_sessions`, giỏ tài khoản; có thể gộp giỏ khách |
| Đăng nhập khách hàng | `user_sessions` | Đọc `users`; gộp giỏ khách vào giỏ tài khoản nếu có |
| Đăng nhập Admin | `user_sessions` | Không tạo/gộp giỏ cho Admin |
| Đăng xuất | `user_sessions` | `revoked_at` có thời gian; dòng phiên không bị xóa |
| Sửa hồ sơ | `users` | Đổi họ tên, điện thoại, địa chỉ; không sửa thông tin người nhận của đơn cũ |
| Đổi mật khẩu | `users` | Thu hồi các phiên khác; vô hiệu hóa yêu cầu khôi phục còn hiệu lực |
| Quên mật khẩu | `password_reset_tokens` | Thành công: cập nhật mật khẩu băm trong `users`, vô hiệu hóa mã và thu hồi phiên |
| Admin đổi vai trò | `users` | Sửa `role_code`, thu hồi phiên; chuyển thành Admin xóa giỏ tài khoản và dòng giỏ |
| Admin khóa/mở khóa | `users` | Sửa `status`, thu hồi phiên; không xóa đơn lịch sử |
| Admin xóa tài khoản | `users` | `status='deleted'`, thu hồi phiên, xóa giỏ; đơn cũ giữ lại |
| Thêm/sửa sản phẩm | `products` | `brands`, `product_options`, `product_colors`, `product_variants`; ghi biến động kho nếu số lượng từng SKU đổi |
| Xóa sản phẩm | `products` | `status='deleted'`; xóa dòng giỏ liên quan; không xóa chi tiết đơn, không tự đưa tồn SKU về 0 |
| Thêm/sửa/xóa địa chỉ giao hàng | `user_addresses` | Đặt địa chỉ mặc định thì các địa chỉ khác bỏ mặc định và `users.default_address` được cập nhật; đơn đã đặt giữ bản sao địa chỉ |
| Viết, sửa, xóa đánh giá | `product_reviews` | Chỉ khi có đơn Đã giao chứa sản phẩm; điểm sao hiển thị trên sản phẩm là trung bình các đánh giá đang `visible` |
| Admin thêm/sửa/xóa danh mục, thương hiệu | `categories`, `brands` | Có ghi `audit_logs`; danh mục/thương hiệu đã từng có sản phẩm (kể cả đã xóa) không xóa hẳn được, chỉ ẩn danh mục |
| Thêm/sửa/xóa dòng giỏ | `cart_items` | `carts` xác định giỏ; không trừ tồn kho |
| Áp/bỏ mã giảm giá | `carts` | Sửa `coupon_id`; không sửa định nghĩa trong `coupons` |
| Đặt hàng thành công | `orders`, `order_items` | Tạo `payments`, lịch sử đơn, biến động kho; giảm tồn SKU, tăng `sold_count`, xóa dòng giỏ, bỏ mã trên giỏ |
| Duyệt giao/hoàn thành | `orders` | Thêm `order_status_history`; không trừ kho lần nữa, không tự đổi thanh toán thành paid |
| Hủy đơn chờ duyệt | `orders` | Hoàn kho SKU, giảm số bán, ghi lịch sử đơn và kho; không đưa hàng trở lại giỏ |

## Trạng thái và những điểm dễ nhầm

- Tài khoản: `active` = hoạt động; `locked` = bị khóa; `deleted` = đã xóa mềm.
- Sản phẩm: `active` = đang bán; `hidden` = trạng thái có trong schema nhưng chưa có thao tác riêng trên giao diện; `deleted` = xóa mềm.
- SKU: `is_active=1` = tổ hợp còn bán. Các size/màu cũ có thể vẫn nằm trong bảng options/colors; đối chiếu SKU đang hoạt động để biết lựa chọn thực tế.
- Đơn hàng: `pending` = Chờ duyệt → `shipping` = Đang giao → `completed` = Hoàn thành. Chỉ đơn `pending` mới hủy sang `cancelled`; đơn đã paid bị chặn hủy trực tiếp.
- Thanh toán: schema có `unpaid`, `paid`, `failed`, `refunded`; backend hiện tạo `unpaid`, chưa có luồng ghi nhận thu tiền/hoàn tiền thực tế. QR chỉ minh họa. Hoàn thành giao hàng không đồng nghĩa đã thanh toán trong database.
- Kho: `initial` = khởi tạo; `adjustment` = điều chỉnh; `sale` = bán/trừ tồn; `cancellation` = hủy/hoàn tồn. `quantity_delta` là chênh lệch; `stock_after` là tồn sau lần đó. Không tạo biến động 0.
- Tổng tồn sản phẩm là tổng `stock` của các SKU `is_active=1`; sản phẩm không có cột `stock` riêng. Sửa tổng tồn hoặc tổ hợp có thể phân bổ lại số lượng giữa các SKU.
- Xóa sản phẩm không xóa vật lý bản ghi hoặc tự xóa tệp ảnh. Ảnh tải lên nằm ở `backend/uploads/`; MySQL chỉ lưu đường dẫn.
- Khi mở website, API bootstrap cũng có thể tạo một giỏ rỗng. Có dòng trong `carts` không có nghĩa khách đã thêm sản phẩm.
- Các bảng danh mục, vai trò, quyền và mã giảm giá tồn tại không có nghĩa website đã có màn hình thêm/sửa/xóa chúng. Một phần cấu hình danh mục giao diện vẫn nằm trong `js/core/config.js`; sửa bảng trực tiếp chưa chắc cập nhật đồng bộ giao diện.
- Tìm kiếm, bộ lọc và mở ảnh không tạo bản ghi nghiệp vụ. Lưu/gửi bị validation từ chối không tạo thay đổi nghiệp vụ thành công; mã khôi phục nhập sai vẫn tăng số lần thử.
- Giao dịch đặt/hủy đơn chạy đồng bộ nhiều bảng và rollback nếu lỗi. Nên thử nghiệp vụ qua website; sửa trực tiếp một cột trong Workbench không tự chạy các bước backend như hoàn/trừ kho, tạo lịch sử hoặc thu hồi phiên.
- Thời gian backend lưu UTC. Kiểm tra thời hạn bằng `UTC_TIMESTAMP()`. Không đưa mật khẩu băm hoặc token băm vào ảnh chụp báo cáo.

## Hai view tiện kiểm tra

- `v_product_catalog`: ghép sản phẩm, thương hiệu, danh mục và tổng tồn SKU hoạt động. View không tự lọc sản phẩm đã xóa; thêm điều kiện `status='active'` nếu cần.
- `v_order_summary`: ghép tổng tiền/trạng thái đơn với phương thức/trạng thái thanh toán.

View là truy vấn tổng hợp từ các bảng gốc, không phải bản sao dữ liệu độc lập. Dùng SELECT để kiểm tra.

## Truy vấn xem dữ liệu an toàn

Chạy từng khối cần dùng. Thay `1` trong các biến dưới đây bằng ID thực tế; không cần nhập lại schema/seed.

```sql
USE apex_sport;

-- 1. Tài khoản: không lấy password_hash.
SELECT id, public_code, full_name, email, phone, default_address,
       role_code, status, updated_at
FROM users ORDER BY id DESC;

-- 2. Sản phẩm và tổng tồn; có cả sản phẩm xóa mềm.
SELECT id, public_code, name, brand, price, stock, status
FROM v_product_catalog ORDER BY id DESC;

-- 3. Size/màu/tồn của một sản phẩm.
SET @product_id = 1;
SELECT v.id AS variant_id, p.name, o.value AS size_quy_cach,
       c.name AS mau, v.sku, v.stock, v.is_active
FROM product_variants v
JOIN products p ON p.id=v.product_id
JOIN product_options o ON o.id=v.option_id
JOIN product_colors c ON c.id=v.color_id
WHERE v.product_id=@product_id ORDER BY v.id;

-- 4. Giỏ hàng: không lấy guest_token_hash.
SELECT c.id AS cart_id, c.user_id, u.full_name,
       CASE WHEN c.user_id IS NULL THEN 'Khach vang lai' ELSE 'Tai khoan' END AS chu_gio,
       cp.code AS ma_giam_gia, c.expires_at
FROM carts c LEFT JOIN users u ON u.id=c.user_id
LEFT JOIN coupons cp ON cp.id=c.coupon_id ORDER BY c.id DESC;

-- 5. Các dòng của một giỏ.
SET @cart_id = 1;
SELECT ci.id, ci.cart_id, p.name, o.value AS size_quy_cach,
       c.name AS mau, ci.quantity, v.stock
FROM cart_items ci
JOIN product_variants v ON v.id=ci.variant_id
JOIN products p ON p.id=v.product_id
JOIN product_options o ON o.id=v.option_id
JOIN product_colors c ON c.id=v.color_id
WHERE ci.cart_id=@cart_id ORDER BY ci.id;

-- 6. Đơn và thanh toán: tránh SELECT * có thông tin người nhận không cần thiết.
SELECT id, order_code, user_id, status, subtotal, discount_amount,
       shipping_fee, total_amount, payment_method, payment_status, created_at
FROM v_order_summary ORDER BY id DESC;

-- 7. Chi tiết và lịch sử một đơn.
SET @order_id = 1;
SELECT order_id, product_code, product_name, option_value, color_name,
       unit_price, quantity, line_total
FROM order_items WHERE order_id=@order_id ORDER BY id;

SELECT h.id, h.order_id, h.from_status, h.to_status,
       u.full_name AS nguoi_thuc_hien, h.note, h.created_at
FROM order_status_history h LEFT JOIN users u ON u.id=h.changed_by
WHERE h.order_id=@order_id ORDER BY h.id;

SELECT order_id, method, status, amount, paid_at, refunded_at
FROM payments WHERE order_id=@order_id;

-- 8. Biến động kho của một sản phẩm.
SELECT m.id, v.sku, m.order_id, m.movement_type,
       m.quantity_delta, m.stock_after, m.note, m.created_at
FROM inventory_movements m JOIN product_variants v ON v.id=m.variant_id
WHERE v.product_id=@product_id ORDER BY m.id DESC;

-- 9. Phiên và yêu cầu khôi phục của một tài khoản: không lấy mã băm.
SET @user_id = 1;
SELECT id, user_id, created_at, expires_at, revoked_at
FROM user_sessions WHERE user_id=@user_id ORDER BY id DESC;
SELECT id, user_id, attempts, created_at, expires_at, used_at
FROM password_reset_tokens WHERE user_id=@user_id ORDER BY id DESC;

-- 10. Danh mục, thương hiệu, mã giảm giá và cấu hình quyền.
SELECT id, parent_id, code, name, is_active FROM categories ORDER BY id;
SELECT id, name, is_active FROM brands ORDER BY id;
SELECT code, label, discount_type, value, min_order_amount,
       starts_at, expires_at, is_active FROM coupons ORDER BY id;
SELECT code, name FROM roles;
SELECT code, name FROM permissions;
SELECT role_code, permission_code FROM role_permissions ORDER BY role_code, permission_code;
```

## Mã nguồn chứng minh

- `backend/services/auth-service.js`: đăng ký/đăng nhập, phiên, hồ sơ, mật khẩu và quản trị tài khoản.
- `backend/services/cart-service.js`: chủ giỏ, dòng giỏ, gộp giỏ và áp mã.
- `backend/services/product-service.js`: sản phẩm, thương hiệu, size/màu, SKU, ảnh và điều chỉnh kho.
- `backend/services/order-service.js`: đặt/hủy đơn, chuyển trạng thái, thanh toán ban đầu và biến động kho.
- `backend/repositories/repository.js`: dữ liệu đọc trả về giao diện.
- `database/01_schema.sql`: 21 bảng, ràng buộc và 2 view; `06_user_addresses.sql` và `11_product_reviews.sql` thêm 2 bảng còn lại, các bản 07–10 thêm cột.
