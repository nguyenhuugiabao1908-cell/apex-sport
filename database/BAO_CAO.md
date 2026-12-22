# APEX SPORT — Số liệu database và nghiệp vụ dùng cho báo cáo

Áp dụng sau khi đã chạy `UPGRADE_DATABASE.cmd` (hoặc cài mới theo `01_schema.sql`, `02_seed.sql`, các bản `04`–`11`).

## 1. Tổng quan

- Kiến trúc: Trình duyệt (HTML, JavaScript, Tailwind) → REST API (Node.js, Express) → MySQL 8.4 (`apex_sport`).
- Database gồm **23 bảng và 2 view** (`v_product_catalog`, `v_order_summary`). Hai bảng thêm so với tài liệu cũ (21 bảng) là `user_addresses` và `product_reviews`.
- Tài khoản kết nối của website chỉ có quyền SELECT, INSERT, UPDATE, DELETE; không được sửa cấu trúc bảng.

| Nhóm | Bảng |
|---|---|
| Tài khoản, phân quyền | `roles`, `permissions`, `role_permissions`, `users`, `user_sessions`, `password_reset_tokens`, `user_addresses` |
| Sản phẩm, kho | `categories`, `brands`, `products`, `product_options`, `product_colors`, `product_variants`, `inventory_movements`, `product_reviews` |
| Mua hàng | `coupons`, `carts`, `cart_items`, `orders`, `order_items`, `payments`, `order_status_history` |
| Nhật ký | `audit_logs` |

## 2. Vai trò

Khách vãng lai (`guest`), Khách hàng (`user`), Nhân viên bán hàng (`staff`), Nhân viên giao hàng (`shipper`), Quản trị viên (`admin`). Quyền của từng vai trò nằm trong `role_permissions`.

## 3. Trạng thái đơn hàng (`orders.status`)

Chờ xác nhận (`pending`) → Đang chuẩn bị hàng (`preparing`) → Đã bàn giao vận chuyển (`handed_over`) → Đang giao (`shipping`) → Đã giao (`completed`). Hủy: `cancelled`.

- "Đang thanh toán" là đơn QR `pending` chưa trả tiền và còn `payment_expires_at`; quá 10 phút thì đơn bị xóa và hoàn kho.
- Chỉ hủy được khi đang Chờ xác nhận hoặc Đang thanh toán và chưa trả tiền.
- Shipper gửi ảnh giao hàng; khách bấm đã nhận, hoặc hệ thống tự xác nhận sau 24 giờ.

## 4. Hạng khách hàng

| Hạng | Tổng chi tiêu của đơn Đã giao | Giảm |
|---|---|---|
| Thành viên | dưới 2.000.000₫ | 0% |
| Bạc | từ 2.000.000₫ | 5% |
| Vàng | từ 5.000.000₫ | 10% |
| Bạch kim | từ 10.000.000₫ | 15% |
| Kim cương | từ 20.000.000₫ | 20% |

Hạng tự động tính từ bảng `orders`. Admin có thể chọn hạng tay (`users.tier_override`: NULL là tự động, 0–4 theo thứ tự bảng trên). Giảm theo hạng cộng với voucher, tổng giảm không vượt tiền hàng.

## 4b. Thêm, sửa, xóa trên giao diện

| Đối tượng | Thêm | Sửa | Xóa | Người thực hiện | Ràng buộc |
|---|---|---|---|---|---|
| Sản phẩm | Có | Có | Xóa mềm | Admin | Giữ lịch sử đơn |
| Danh mục (2 cấp) | Có | Tên, biểu tượng, mô tả, ẩn/hiện | Xóa hẳn | Admin | Không xóa khi còn danh mục con hoặc đã có sản phẩm; không ẩn khi còn sản phẩm đang bán |
| Thương hiệu | Có | Tên | Xóa hẳn | Admin | Không xóa khi đã gắn với sản phẩm |
| Tài khoản | Có | Họ tên, email, SĐT, vai trò, hạng, khóa, mật khẩu | Xóa mềm | Admin | Email và SĐT không trùng; không tự khóa/xóa/hạ quyền mình |
| Đánh giá | Khách đã nhận hàng | Chủ đánh giá; Admin ẩn/hiện | Chủ đánh giá hoặc Admin | Khách hàng, Admin | Mỗi khách một đánh giá cho một sản phẩm, 1–5 sao |
| Voucher | Có | Có | Có | Admin | |
| Sổ địa chỉ | Có | Có | Có | Chủ tài khoản | |

Mọi thay đổi danh mục, thương hiệu, tài khoản và đánh giá được ghi vào `audit_logs`.

Điểm sao của sản phẩm là trung bình các đánh giá đang hiện. Sản phẩm chưa có đánh giá nào vẫn hiện số sao mẫu.

## 4c. Thống kê và báo cáo (Admin, quyền `audit.view`)

- Số liệu chỉ tính đơn **Đã giao**, lọc theo `orders.completed_at` quy đổi sang giờ Việt Nam. Khoảng chọn: 7 ngày, 30 ngày, năm nay, tất cả, hoặc từ ngày đến ngày.
- Doanh thu thực thu = tiền hàng − giảm giá (voucher và hạng) + phí giao hàng.
- Doanh thu theo danh mục, thương hiệu, sản phẩm là tiền hàng (`order_items.line_total`), chưa trừ giảm giá, theo danh mục và thương hiệu hiện tại của sản phẩm.
- Có sản phẩm bán chạy, khách chi tiêu nhiều nhất, số đơn theo trạng thái (tính theo ngày đặt).
- Xuất Excel `.xlsx` gồm 6 trang: Tổng quan, Sản phẩm bán chạy, Theo danh mục, Theo thương hiệu, Khách hàng, Đơn đã giao.
- Biểu đồ doanh số ở trang Tổng quan tính theo **ngày đặt** và gồm mọi đơn chưa hủy, nên có thể khác số ở trang Thống kê.

```sql
-- Sản phẩm bán chạy (đơn đã giao)
SELECT i.product_code, i.product_name, SUM(i.quantity) AS so_luong, SUM(i.line_total) AS tien_hang
FROM orders o JOIN order_items i ON i.order_id = o.id
WHERE o.status = 'completed'
GROUP BY i.product_code, i.product_name ORDER BY so_luong DESC LIMIT 10;

-- Doanh thu theo danh mục chính
SELECT COALESCE(parent.name, c.name) AS danh_muc, SUM(i.line_total) AS tien_hang
FROM orders o JOIN order_items i ON i.order_id = o.id
JOIN products p ON p.public_code = i.product_code
JOIN categories c ON c.id = p.category_id
LEFT JOIN categories parent ON parent.id = c.parent_id
WHERE o.status = 'completed'
GROUP BY COALESCE(parent.id, c.id), COALESCE(parent.name, c.name) ORDER BY tien_hang DESC;

-- Doanh thu theo tháng (giờ Việt Nam)
SELECT DATE_FORMAT(CONVERT_TZ(completed_at, '+00:00', '+07:00'), '%Y-%m') AS thang,
       COUNT(*) AS so_don, SUM(total_amount) AS doanh_thu
FROM orders WHERE status = 'completed' GROUP BY thang ORDER BY thang;
```

## 4d. Trợ lý cửa hàng (chatbot)

- Nút chat ở góc phải dưới. Khách chưa đăng nhập cũng dùng được.
- Có hai chế độ. Mặc định là **theo quy tắc từ khóa** (`js/features/chatbot.js`): không phải trí tuệ nhân tạo, không gọi dịch vụ ngoài, hiểu tiếng Việt có dấu hoặc không dấu.
- Chế độ **AI** (tùy chọn): Admin bấm nút bánh răng trên hộp chat để gắn API key của Google Gemini, Groq hoặc OpenRouter. Máy chủ (`backend/services/chat-service.js`) gửi cho AI: quy tắc "chỉ trả lời về cửa hàng", thông tin shop, danh sách sản phẩm, mã công khai và câu hỏi. Cần Internet; hết lượt hoặc lỗi thì tự quay về chế độ quy tắc.
- Bảo mật: key lưu ở `backend/runtime/chat-ai.json`, không gửi về trình duyệt; chỉ Admin (quyền `admin.access`) cấu hình; không gửi đơn hàng, tài khoản cho AI; câu có email hoặc số điện thoại được trả lời tại chỗ; mỗi máy tối đa 20 câu trong 5 phút.
- Ở chế độ AI, việc "chỉ trả lời về cửa hàng" dựa vào chỉ dẫn gửi cho mô hình nên không bảo đảm tuyệt đối; AI có thể trả lời sai.
- Trả lời về: tìm sản phẩm theo tên, thương hiệu, mức giá, size; hàng bán chạy, giảm giá; mã công khai; hạng thành viên; phí giao hàng; thanh toán; đổi trả, bảo hành; liên hệ; tài khoản; đơn hàng của chính người đăng nhập.
- Câu hỏi ngoài phạm vi cửa hàng bị từ chối lịch sự.
- Không lưu hội thoại vào database; đổi tài khoản hoặc tải lại trang thì hội thoại bị xóa.

## 5. Câu lệnh minh họa (chỉ đọc)

```sql
USE apex_sport;
SHOW FULL TABLES;

-- Lịch sử thêm, sửa, xóa
SELECT id, actor_name, action, entity_type, entity_label, changes, created_at
FROM audit_logs ORDER BY id DESC LIMIT 20;

-- Đơn hàng, người giao và mã vận đơn
SELECT o.order_code, o.status, o.tracking_code, s.full_name AS shipper, o.discount_amount, o.total_amount
FROM orders o LEFT JOIN users s ON s.id = o.shipper_id ORDER BY o.id DESC;

-- Các bước của một đơn
SELECT from_status, to_status, note, created_at FROM order_status_history
WHERE order_id = (SELECT MAX(id) FROM orders) ORDER BY created_at, id;

-- Sổ địa chỉ
SELECT u.full_name, a.full_address, a.is_default FROM user_addresses a JOIN users u ON u.id = a.user_id;

-- Danh mục cha, con và số sản phẩm
SELECT parent.name AS danh_muc_cha, c.name AS danh_muc, COUNT(p.id) AS so_san_pham
FROM categories c LEFT JOIN categories parent ON parent.id = c.parent_id
LEFT JOIN products p ON p.category_id = c.id
GROUP BY c.id, parent.name, c.name ORDER BY COALESCE(c.parent_id, c.id), c.parent_id IS NOT NULL, c.id;

-- Đánh giá sản phẩm
SELECT p.name AS san_pham, u.full_name AS khach, r.rating, r.comment, r.status, r.created_at
FROM product_reviews r JOIN products p ON p.id = r.product_id JOIN users u ON u.id = r.user_id
ORDER BY r.id DESC;

-- Chi tiêu và hạng chọn tay của khách
SELECT u.full_name, u.tier_override, COALESCE(SUM(o.total_amount), 0) AS da_chi_tieu
FROM users u LEFT JOIN orders o ON o.user_id = u.id AND o.status = 'completed'
WHERE u.role_code = 'user' AND u.status <> 'deleted'
GROUP BY u.id, u.full_name, u.tier_override ORDER BY da_chi_tieu DESC;
```

## 6. Giới hạn hiện tại (nên nêu trong phần hướng phát triển)

- Phiên mã QR, sổ đối soát giao dịch và cấu hình ngân hàng vẫn lưu ở file trong `backend/runtime/`, chưa có bảng riêng.
- Xác nhận chuyển khoản thật cần cấu hình token SePay; khi demo dùng chức năng giả lập.
- Mã quên mật khẩu hiển thị tại chỗ, chưa gửi email/SMS.
- Chưa có hoàn tiền, đổi trả.
- Chatbot ở chế độ quy tắc chỉ hiểu các chủ đề đã khai báo và không nhớ ngữ cảnh; chế độ AI phụ thuộc Internet và hạn mức miễn phí của nhà cung cấp.
- Đánh giá chỉ gồm số sao và chữ, chưa có ảnh hay phản hồi của cửa hàng.
- Mốc hạng khách hàng khai báo trong `backend/services/tier-service.js`, chưa chỉnh được trên giao diện.

## 7. Chức năng giả lập và dữ liệu mẫu (phục vụ kiểm thử, demo)

Đồ án chạy trên máy cục bộ nên giữ các phần sau để trình diễn trọn quy trình mà không cần dịch vụ ngoài.

| Phần demo | Dùng để | Khi triển khai thật cần |
|---|---|---|
| Giả lập chuyển khoản QR | Chuyển đơn sang đã thanh toán, không cần chuyển tiền | Tắt chức năng; chỉ nhận xác nhận từ SePay hoặc ngân hàng |
| Giả lập quá 10 phút chưa thanh toán | Xem ngay việc tự xóa đơn chờ thanh toán | Tắt chức năng |
| Tua qua 24 giờ, tạo ảnh giao hàng mẫu (đang ẩn, bật bằng `DEMO_TOOLS = true` trong `js/core/config.js`) | Xem ngay việc tự xác nhận đã giao; thử giao hàng không cần máy ảnh | Giữ ẩn |
| Mã quên mật khẩu hiện trên màn hình | Thử đặt lại mật khẩu | Gửi mã qua email hoặc SMS |
| Số đã bán; số sao của sản phẩm chưa có đánh giá | Giao diện có dữ liệu để sắp xếp, hiển thị | Tính từ đơn hàng và đánh giá thật |

Các chức năng giả lập chưa kiểm tra chặt chủ đơn hàng, nên không được đưa nguyên trạng lên môi trường công khai.
