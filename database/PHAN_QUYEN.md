# Phân quyền APEX SPORT

> Một số số liệu bên dưới viết trước khi có shipper, sổ địa chỉ và hạng khách hàng. Số liệu mới nhất: [BAO_CAO.md](BAO_CAO.md).

Cập nhật ngày 06/11/2026. Có bốn nhóm sử dụng: Khách vãng lai, Khách hàng (`user`), Nhân viên bán hàng (`staff`), Quản trị viên (`admin`). Khách vãng lai không phải một tài khoản trong `users`.

## Bảng quyền nghiệp vụ

| Chức năng | Khách vãng lai | Khách hàng | Nhân viên bán hàng | Admin |
|---|:---:|:---:|:---:|:---:|
| Xem, tìm, lọc sản phẩm trên cửa hàng công khai | Có | Có | Có | Có |
| Đăng ký khách hàng | Có | Không cần | Không cần | Không cần |
| Giỏ hàng, áp mã giảm giá | Có | Có | Không | Không |
| Đặt hàng | Cần đăng nhập khách hàng | Có | Không | Không |
| Xem/hủy đơn chờ duyệt của chính mình | Không | Có | Không dùng chức năng mua hàng | Không dùng chức năng mua hàng |
| Sửa hồ sơ/đổi mật khẩu cá nhân | Không | Có | Có | Có |
| Vào khu vực làm việc | Không | Không | Có | Có |
| Tra cứu sản phẩm, giá, size/màu, tồn kho trong khu vực làm việc | Không | Không | Có | Có |
| Thêm/sửa/xóa sản phẩm và chỉnh tồn | Không | Không | Không | Có |
| Xem chi tiết và lịch sử mọi đơn | Không | Không | Có | Có |
| Duyệt giao/hoàn thành/hủy đơn chờ duyệt | Không | Không | Có | Có |
| Xem tổng quan quản trị | Không | Không | Không | Có |
| Quản lý tài khoản, khóa/mở khóa/xóa mềm, cấp vai trò | Không | Không | Không | Có |
| Xem toàn bộ nhật ký audit_logs | Không | Không | Không | Có |
| Xem ma trận phân quyền | Không | Không | Không | Có |

Hủy đơn phải tuân theo trạng thái hiện tại và điều kiện chưa thanh toán; nhân viên không được bỏ qua các kiểm tra kho, hoàn tiền hoặc chuyển trạng thái. QR và ghi nhận thanh toán vẫn là giới hạn của phiên bản đồ án, chưa thêm quyền xác nhận thu tiền.

## Dữ liệu MySQL

- `roles`: bốn loại vai trò.
- `permissions`: 12 mã quyền nghiệp vụ.
- `role_permissions`: 18 cặp vai trò–quyền trong cấu hình mặc định.
- `users.role_code`: vai trò của từng tài khoản.
- `user_sessions`: phiên bị thu hồi khi tài khoản đổi vai trò, bị khóa hoặc xóa.
- `audit_logs`: ghi thay đổi vai trò/trạng thái tài khoản và người xử lý đơn.
- `order_status_history.changed_by`: liên kết nhân viên/Admin đã xử lý đơn.

Ba quyền bổ sung là `dashboard.access` (khu vực làm việc), `product.view` (tra cứu sản phẩm trong khu vực làm việc), `audit.view` (xem nhật ký chung). `admin.access` giữ quyền xem tổng quan quản trị riêng của Admin. Việc xem cửa hàng công khai không yêu cầu `product.view`.

Nhân viên mặc định chỉ có: `dashboard.access`, `product.view`, `order.manage`, `profile.edit`.

## Sử dụng trên website

- Nhân viên đăng nhập bằng tên đăng nhập hoặc email được cấp, bấm **Nhân viên bán hàng** hoặc **Khu vực nhân viên** trong menu tài khoản. Khu vực làm việc chỉ có **Tra cứu sản phẩm** và **Quản lý đơn hàng**. Chi tiết đơn có lịch sử xử lý.
- Admin mở **Quản trị Admin → Phân quyền** để xem quyền thực tế đọc từ MySQL.
- Admin mở **Quản lý người dùng**, bấm **Đổi: Nhân viên bán hàng / Khách hàng / Quản trị viên** trên tài khoản cần thay đổi rồi xác nhận. Không được tự đổi quyền, khóa hoặc xóa chính mình.
- Mỗi tài khoản có một vai trò. Chuyển từ khách hàng sang nhân viên/Admin sẽ xóa giỏ tài khoản và các dòng giỏ, giữ nguyên đơn cũ, thu hồi phiên đăng nhập. Người đó phải đăng nhập lại.
- Ma trận quyền là bảng tra cứu cấu hình vai trò, chưa có màn hình tùy chỉnh từng quyền độc lập. Admin cấp vai trò cho từng tài khoản qua các nút trên.
- Đăng ký công khai luôn tạo vai trò `user`; tham số giả mạo `role` từ trình duyệt không cấp được quyền staff/admin.
- Ẩn nút ở giao diện đi kèm kiểm tra quyền tại API. Nhân viên gọi trực tiếp API sửa/xóa sản phẩm, quản lý tài khoản hoặc xem audit_logs bị trả 403.

## Tài khoản nhân viên mẫu

Tài khoản được cấp có username **`nhanvien`**, email **`nhanvien@apexsport.vn`**, mã công khai `u_staff_demo`. Mật khẩu khởi tạo được thông báo riêng khi bàn giao; không đưa mật khẩu hoặc hash vào báo cáo Word. Có thể đổi mật khẩu trong Hồ sơ của tôi → Đổi mật khẩu.

Trên máy hiện tại đã tạo tài khoản. Khi cài trên máy khác, schema và seed mới đã có vai trò/quyền/tài khoản mẫu; không nhập lại seed vào database đang có dữ liệu.

Database cũ: chạy `npm.cmd run setup:staff`. Script đọc cấu hình `.env`, áp dụng `05_staff_permissions.sql`, tạo tài khoản mẫu nếu chưa tồn tại và ghi nhật ký. Chỉ dùng quyền dữ liệu hiện có, không yêu cầu root hoặc sửa cấu trúc bảng. Chạy lại không đặt lại mật khẩu hay vai trò/trạng thái tài khoản đã có; nếu tài khoản trùng hoặc đã bị đổi vai trò/trạng thái, script dừng để tránh ghi đè.

## Truy vấn kiểm tra trong Workbench

```sql
USE apex_sport;

-- Tài khoản và vai trò; không chọn mật khẩu/hash.
SELECT u.id, u.public_code, u.username, u.full_name, r.name AS vai_tro, u.status
FROM users u JOIN roles r ON r.code=u.role_code
ORDER BY u.id;

-- Từng vai trò được cấp quyền gì?
SELECT r.name AS vai_tro, p.code AS ma_quyen, p.name AS chuc_nang
FROM role_permissions rp JOIN roles r ON r.code=rp.role_code
JOIN permissions p ON p.code=rp.permission_code
ORDER BY rp.role_code,p.code;

-- Các lần xử lý đơn do nhân viên thực hiện.
SELECT o.order_code, u.full_name, h.from_status, h.to_status, h.created_at
FROM order_status_history h JOIN orders o ON o.id=h.order_id
JOIN users u ON u.id=h.changed_by
WHERE u.public_code='u_staff_demo'
ORDER BY h.id DESC;
```

## Mã nguồn đối chiếu

- `backend/security/index.js`: `allowed`, `authorize`, kiểm tra trạng thái tài khoản và quyền MySQL.
- `backend/repositories/repository.js`: nhân viên/Admin đọc mọi đơn theo quyền `order.manage`; chỉ Admin nhận danh sách tài khoản; không đọc/tạo giỏ cho vai trò không có `cart.use`.
- `backend/services/auth-service.js`: đăng ký user, đổi vai trò ba loại, xóa giỏ/thu hồi phiên, ghi audit.
- `backend/services/order-service.js`: nhân viên được thao tác mọi đơn theo quyền, trả lịch sử xử lý sau kiểm tra quyền sở hữu/quản lý.
- `backend/services/audit-service.js`: `audit.view` và vai trò admin để đọc nhật ký chung.
- `js/features/admin.js`, `events.js`, `config.js`, `account.js`, `header.js`, `index.html`: menu, nút và màn hình theo quyền.
- `database/02_seed.sql`, `05_staff_permissions.sql`, `backend/scripts/setup-staff.js`: dữ liệu cài mới/nâng cấp.
- `backend/test/integration.cjs`, `browser.cjs`, `database/verify-isolated.cjs`: kiểm tra quyền API, thu hồi phiên, giao diện và trigger chặn staff mua hàng.
