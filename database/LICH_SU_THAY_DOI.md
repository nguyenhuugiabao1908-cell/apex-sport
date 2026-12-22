# Lịch sử thay đổi dữ liệu

Chức năng bổ sung ngày 06/11/2026, khi database có **21 bảng** (thêm `audit_logs` bên cạnh 20 bảng nghiệp vụ cũ). Đến 22/12/2026 database có **23 bảng** nhờ `user_addresses` và `product_reviews`. Không thể dựng lại các thay đổi trước khi bật chức năng.

## Xem trên website

Đăng nhập Admin → Quản trị Admin → **Lịch sử thay đổi**. Chọn nhóm Sản phẩm/Kho Voucher/Tài khoản/Giỏ hàng/Đơn hàng/Danh mục/Thương hiệu/Đánh giá; bấm vào bản ghi để mở bảng **Thông số – Trước thay đổi – Sau thay đổi**. Mỗi trang tối đa 50 bản ghi, có nút xem cũ hơn và tải mới nhất. Người dùng thường và khách không được gọi API xem lịch sử.

Ví dụ đổi giá 2.890.000 thành 2.790.000: `products.price` giữ giá hiện tại, còn `audit_logs` có một dòng `update`, trong `changes` ghi `price: 2890000 → 2790000`. `old_price` vẫn là giá gốc dùng hiển thị giảm giá, không phải giá trước lần sửa.

## Xem trong MySQL Workbench

Refresh danh sách Tables để thấy `audit_logs`, rồi chạy:

```sql
USE apex_sport;
SELECT id, actor_name, action, entity_type, entity_id, entity_label,
       changes, created_at
FROM audit_logs ORDER BY id DESC LIMIT 100;

-- Toàn bộ lịch sử của sản phẩm p01; thay bằng public_code thực tế.
SELECT id, actor_name, action, before_data, after_data, changes, created_at
FROM audit_logs
WHERE entity_type='products' AND entity_id='p01'
ORDER BY id DESC;

-- Chỉ những lần thực sự thay đổi giá của sản phẩm đã tồn tại.
SELECT id, actor_name, entity_label,
       JSON_UNQUOTE(JSON_EXTRACT(before_data,'$.price')) AS gia_truoc,
       JSON_UNQUOTE(JSON_EXTRACT(after_data,'$.price')) AS gia_sau,
       CONVERT_TZ(created_at,'+00:00','+07:00') AS luc_sua_gio_viet_nam
FROM audit_logs
WHERE entity_type='products' AND action='update'
  AND NOT (JSON_EXTRACT(before_data,'$.price') <=> JSON_EXTRACT(after_data,'$.price'))
ORDER BY id DESC;
```

Thời gian trong bảng là UTC; website hiển thị theo giờ trình duyệt. Chạy lại SELECT sau khi thao tác website để làm mới kết quả.

## Cấu trúc bảng audit_logs

| Cột | Ý nghĩa |
|---|---|
| `id` | Mã bản ghi nhật ký |
| `actor_id` | ID tài khoản thực hiện; NULL với giỏ khách hoặc yêu cầu khôi phục không có phiên xác thực |
| `actor_name` | Tên người thực hiện tại thời điểm thao tác; không đổi theo tên hồ sơ sửa sau này |
| `action` | create, update, delete; hoặc hành động cụ thể bên dưới |
| `entity_type` | products, users, carts, orders |
| `entity_id` | products/users dùng public_code; carts/orders dùng ID nội bộ, lưu dạng chuỗi |
| `entity_label` | Tên sản phẩm/tài khoản, mã đơn hoặc nhãn giỏ tại thời điểm ghi |
| `before_data` | Bản chụp các trường được phép lưu trước thao tác; NULL khi tạo mới hoặc sự kiện đổi mật khẩu |
| `after_data` | Bản chụp sau thao tác; xóa mềm giữ trạng thái deleted |
| `changes` | Mảng trường thực sự thay đổi, mỗi phần tử gồm field, before, after |
| `created_at` | Thời điểm ghi |

Nhật ký chỉ chụp những trường nghiệp vụ đã chọn, không sao chép toàn bộ request hoặc toàn bộ hàng SQL.

## Phạm vi ghi nhận

| Nhóm | Những thao tác được ghi |
|---|---|
| Sản phẩm | Thêm, sửa tên/giá/mô tả/danh mục/thương hiệu/ảnh/nổi bật/quy cách, size–màu–tồn SKU, xóa mềm |
| Tài khoản | Đăng ký, sửa hồ sơ, đổi vai trò, khóa/mở khóa, xóa mềm; đổi/khôi phục mật khẩu chỉ ghi `password_changed=true` |
| Danh mục, thương hiệu | Thêm, sửa, xóa |
| Đánh giá | Viết, sửa, ẩn/hiện, xóa |
| Giỏ hàng | Thêm dòng (`add_item`), sửa số lượng (`update`), bỏ dòng (`remove_item`), xóa giỏ (`clear`), đổi mã (`coupon`), gộp giỏ (`merge`), làm trống sau đặt hàng (`checkout`) |
| Đơn hàng | Tạo (`create`), chuyển trạng thái (`advance`), hủy (`cancel`) |

- Mỗi thao tác ghi lịch sử **trong cùng transaction** với dữ liệu nghiệp vụ. Lỗi ghi lịch sử làm rollback thao tác tương ứng, không báo thành công khi thiếu nhật ký.
- Lưu mà không đổi trường theo dõi không tạo bản ghi. Thao tác validation thất bại không ghi lịch sử thành công.
- Khôi phục mật khẩu không gán người thao tác là chủ tài khoản chỉ dựa trên email; nhật ký đánh dấu không có phiên xác thực. Không lưu mật khẩu, password hash, mã khôi phục, session/guest token hoặc cấu hình bí mật.
- Nhật ký giỏ có ID SKU, tên sản phẩm, size/màu và số lượng; không lưu token xác định khách. Khách vãng lai không có tên cá nhân xác thực.
- Thao tác sản phẩm có thể tự điều chỉnh/xóa các dòng giỏ liên quan; thao tác quản trị tài khoản có thể xóa giỏ/thu hồi phiên. Đây là tác động phụ của thao tác chính, không tạo nhật ký riêng cho từng dòng bị ảnh hưởng.
- Tồn kho do đặt/hủy đơn vẫn xem chi tiết ở `inventory_movements`; trạng thái đơn vẫn có `order_status_history`. Không tạo thêm nhật ký sản phẩm riêng cho mỗi lần bán.
- Mở trang, tìm kiếm, đăng nhập/đăng xuất, nhập sai mã khôi phục không thuộc nhật ký thay đổi nghiệp vụ này. Phiên và lần thử khôi phục vẫn theo dõi ở các bảng chuyên biệt.
- **Sửa trực tiếp bằng Workbench không đi qua service nên không được tự ghi vào audit_logs.** Nhật ký hiện ghi các luồng website, chưa dùng trigger để kiểm toán mọi câu SQL.
- Chưa có giao diện sửa/xóa nhật ký hoặc khôi phục dữ liệu từ nhật ký. Tài khoản SQL quản trị vẫn có thể thay đổi dữ liệu; đây không phải kho nhật ký chống sửa đổi.

## Cài mới hoặc nâng cấp

- Cài mới: `01_schema.sql` đã có 21 bảng (gồm `audit_logs`); chạy tiếp các bản `06`–`11` hoặc `UPGRADE_DATABASE.cmd` để đủ 23 bảng. Nhập seed một lần khi database trống.
- Database cũ: chỉ chạy `04_audit_logs.sql` bằng root trong Workbench, hoặc chạy `database/enable-history.ps1` và nhập mật khẩu MySQL tại cửa sổ. Script chỉ thêm bảng còn thiếu, không nhập seed, không xóa dữ liệu, không cấp thêm quyền DDL cho backend.
- Chạy lại migration không làm mất lịch sử. Backend kiểm tra bảng tồn tại khi khởi động.

## Mã nguồn và API

- `backend/services/audit-service.js`: bản chụp an toàn, so sánh trước/sau, ghi SQL và phân trang.
- `backend/services/product-service.js`, `auth-service.js`, `cart-service.js`, `order-service.js`: gọi record trong transaction nghiệp vụ.
- `GET /api/admin/audit-logs?type=products&before=123`: Admin; type tùy chọn, before là ID cuối trang trước; trả tối đa 50 dòng và next.
- `js/features/admin.js`, `js/features/events.js`: tab xem, bộ lọc, phân trang, escape nội dung trước khi hiển thị.
- `backend/test/integration.cjs`, `browser.cjs`: kiểm tra giá cũ/mới, no-op, rollback, quyền xem, phân trang, bí mật và giao diện.
