# Cơ sở dữ liệu MySQL cho APEX SPORT

> Một số số liệu bên dưới viết trước khi có shipper, sổ địa chỉ và hạng khách hàng. Số liệu mới nhất: [BAO_CAO.md](BAO_CAO.md).

Tra cứu theo từng thao tác website: [Hướng dẫn kiểm tra toàn bộ bảng và dữ liệu](HUONG_DAN_KIEM_TRA_DU_LIEU.md).

**Cập nhật 22/12/2026:** database hiện có **23 bảng và 2 view**: 21 bảng trong `01_schema.sql` (gồm `audit_logs`) cộng `user_addresses` (bản 06) và `product_reviews` (bản 11). Các bản 07–10 thêm cột cho giao hàng, voucher kho, thanh toán QR và hạng khách. Database cũ nhấp đúp `UPGRADE_DATABASE.cmd` ở thư mục gốc để áp dụng bản 06–11. Xem [Lịch sử thay đổi](LICH_SU_THAY_DOI.md). Các số liệu 20 và 21 bảng bên dưới là của các đợt nhập ban đầu.

Đã bổ sung vai trò **staff – Nhân viên bán hàng**, tài khoản mẫu `nhanvien` và bảng quyền cho bốn nhóm sử dụng. Nâng cấp bằng `npm.cmd run setup:staff`; xem [PHAN_QUYEN.md](PHAN_QUYEN.md). Bộ seed hiện có 3 tài khoản mẫu.

Thiết kế dựa trên chức năng của website và các module `backend/services/*-service.js`. Dữ liệu mẫu cài mới nằm trong `02_seed.sql`. Đích kiểm thử là **MySQL Community Server 8.4.6** đã cài trên máy.

**Trạng thái sau triển khai ngày 05/11/2026:** đã nhập thực tế vào dịch vụ **MySQL84**, máy chủ `127.0.0.1:3306`, database **`apex_sport`**; khi nhập có **20 bảng, 2 view, 4 trigger, 32 sản phẩm và 159 biến thể**. **Website đã kết nối MySQL qua backend Node.js/Express**, thao tác lưu được gửi qua API. Mở bằng `START_WEBSITE.cmd` hoặc http://127.0.0.1:3000. Backend dùng tài khoản kỹ thuật riêng đã cấu hình, không dùng root. Cấu trúc cho Word: [WORD_DATABASE.md](WORD_DATABASE.md), [DATABASE_COLUMNS.tsv](DATABASE_COLUMNS.tsv), [DATABASE_RELATIONSHIPS.tsv](DATABASE_RELATIONSHIPS.tsv).

## Các tệp

| Tệp | Nội dung |
|---|---|
| `01_schema.sql` | Tạo database `apex_sport`, 21 bảng InnoDB (đủ 23 bảng sau khi áp dụng bản 06 và 11), khóa ngoại, CHECK, 4 trigger và 2 view |
| `02_seed.sql` | 32 sản phẩm, 159 SKU, 12 danh mục, 11 thương hiệu, 3 tài khoản mẫu, 3 mã giảm giá và bảng quyền |
| `03_queries.sql` | 10 truy vấn đọc dữ liệu phục vụ giao diện, quản trị và đối soát |
| `04_audit_logs.sql` | Thêm bảng nhật ký vào database cũ; giữ nguyên dữ liệu |
| `enable-history.ps1` | Chạy migration nhật ký bằng mật khẩu root nhập tại máy |
| `LICH_SU_THAY_DOI.md` | Hướng dẫn xem lịch sử giá, sản phẩm, tài khoản, giỏ và đơn |
| `05_staff_permissions.sql` | Bổ sung vai trò nhân viên và quyền truy cập khu vực làm việc; không ghi đè tài khoản |
| `PHAN_QUYEN.md` | Ma trận quyền Khách/Khách hàng/Nhân viên/Admin và truy vấn kiểm tra |
| `ERD.md` | Sơ đồ quan hệ và giải thích các liên kết |
| `verify-isolated.cjs` | Kiểm thử bằng một MySQL tạm trên cổng riêng, không dùng dữ liệu dịch vụ MySQL84 |
| `import-mysql.ps1` | Nhập schema/dữ liệu vào MySQL đang chạy bằng mật khẩu nhập trực tiếp trên máy |
| `06_user_addresses.sql` | Thêm bảng `user_addresses` (sổ địa chỉ giao hàng) |
| `07_shipping_workflow.sql` | Thêm trạng thái bàn giao vận chuyển, shipper, mã vận đơn, ảnh xác nhận giao vào `orders` |
| `08_voucher_warehouse.sql` | Thêm `is_public`, `usage_limit` cho `coupons` (kho voucher) |
| `09_qr_payment_flow.sql` | Thêm hạn thanh toán 10 phút cho đơn chuyển khoản QR |
| `10_customer_tier.sql` | Thêm `users.tier_override` (hạng khách chọn tay) |
| `11_product_reviews.sql` | Thêm bảng `product_reviews` (đánh giá sản phẩm) |
| `upgrade-all.ps1` | Sao lưu rồi chạy lần lượt bản 06–11; chạy lại nhiều lần vẫn an toàn (gọi qua `UPGRADE_DATABASE.cmd`) |

## Chạy tự động trên MySQL đang dùng

Chạy `import-mysql.ps1` trong PowerShell và nhập mật khẩu MySQL tại cửa sổ đó. Mật khẩu không được lưu vào tệp hoặc đưa vào tham số dòng lệnh.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File D:\DACNCNPM\database\import-mysql.ps1
```

Chương trình kết nối `127.0.0.1:3306`, mặc định tài khoản `root`. Khi database chưa có bảng, chương trình chạy `01_schema.sql`; khi toàn bộ bảng còn trống, chương trình chạy `02_seed.sql`. Nếu đủ bảng và đã có dữ liệu, chương trình giữ lại dữ liệu đó. Nếu phát hiện cấu trúc chỉ có một phần hoặc khác thiết kế, chương trình dừng, không xóa bảng để chạy lại.

Sau khi thành công, refresh **Schemas** trong kết nối MySQL Workbench để thấy `apex_sport`. Các tệp sau được xuất từ chính MySQL đang chạy:

- `import-result.json`: trạng thái nhập và số lượng đã kiểm tra, không chứa mật khẩu.
- `WORD_DATABASE.md`: cấu trúc 23 bảng và quan hệ khóa ngoại (sinh lại ngày 22/12/2026 từ database có đủ bản 06–11) để sử dụng trong báo cáo Word.
- `DATABASE_COLUMNS.tsv`: danh sách cột, kiểu dữ liệu, NULL, khóa và mô tả; có thể mở trong Excel rồi đưa vào Word.
- `DATABASE_RELATIONSHIPS.tsv`: các cặp bảng/cột tham chiếu.

Các tệp xuất chỉ chứa cấu trúc và số lượng, không chứa dữ liệu tài khoản hoặc token thực. Các thao tác giao diện hiện được nối qua [backend API](../backend/README.md), không dùng localStorage để lưu dữ liệu nghiệp vụ.

Tiện ích đặt lại root dùng một lần và các tệp kết quả cũ đã được dọn sau khi MySQL hoạt động. Workbench vẫn dùng mật khẩu do chủ máy đặt; backend sử dụng tài khoản ứng dụng riêng.

Tham khảo phương pháp chính thức: [MySQL 8.4 — How to Reset the Root Password](https://dev.mysql.com/doc/refman/8.4/en/resetting-permissions.html).

Luồng hiện tại: **HTML/JavaScript → API backend cổng 3000 → MySQL cổng 3306**. Trình duyệt không giữ mật khẩu MySQL và không kết nối trực tiếp cổng 3306. Không cần nhập lại schema/seed khi mở website; chỉ nhập các SQL này khi cài mới.

## Nhập bằng MySQL Workbench

1. Mở MySQL Workbench và kết nối MySQL84 bằng tài khoản MySQL của bạn.
2. Chọn **File → Open SQL Script**, mở `D:/DACNCNPM/database/01_schema.sql`.
3. Chạy toàn bộ tệp bằng biểu tượng tia sét. Tệp đã có `CREATE DATABASE` và `USE apex_sport`.
4. Mở và chạy toàn bộ `02_seed.sql` một lần.
5. Refresh khung **Schemas**, mở `apex_sport → Tables`.
6. Chạy `03_queries.sql` để xem sản phẩm, các SKU, quyền và các thống kê mẫu.

Các tệp không chứa `DROP DATABASE` hoặc `DROP TABLE`. `01_schema.sql` dành cho database mới: nếu đã có bảng cùng tên, dừng và kiểm tra thay vì xóa dữ liệu. `02_seed.sql` cũng chỉ nhập một lần vào các bảng trống; không dùng tùy chọn bỏ qua lỗi hoặc tiếp tục chạy sau lỗi. Nếu nhập seed lỗi giữa chừng trong Workbench, chạy `ROLLBACK;` ở chính tab/kết nối đó trước khi xử lý nguyên nhân.

Có thể dùng MySQL Command Line Client thay cho Workbench. Trong PowerShell:

```powershell
& 'C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe' --default-character-set=utf8mb4 -u root -p
```

Sau khi nhập mật khẩu trong lời nhắc của MySQL:

```sql
SOURCE D:/DACNCNPM/database/01_schema.sql;
SOURCE D:/DACNCNPM/database/02_seed.sql;
SOURCE D:/DACNCNPM/database/03_queries.sql;
```

Tài khoản MySQL cần quyền tạo schema/bảng/view/trigger và chèn dữ liệu. Không cần sửa cấu hình dịch vụ đang chạy.

## Các nhóm bảng

| Nhóm | Bảng | Dữ liệu chính |
|---|---|---|
| Phân quyền | `roles`, `permissions`, `role_permissions` | Ba vai trò và quyền đúng theo ứng dụng |
| Tài khoản | `users` | Hồ sơ, email/username duy nhất, mật khẩu băm, trạng thái |
| Xác thực | `user_sessions`, `password_reset_tokens` | Bản băm token, thời hạn, thu hồi/sử dụng và số lần thử |
| Danh mục | `categories`, `brands` | Danh mục cha/con, thương hiệu |
| Sản phẩm | `products` | Giá, giá cũ, nội dung, ảnh chính, nổi bật, số đã bán, điểm hiển thị |
| Biến thể | `product_options`, `product_colors`, `product_variants` | Size/quy cách, màu và ảnh riêng, SKU và tồn kho |
| Giỏ hàng | `carts`, `cart_items` | Chủ giỏ, SKU, số lượng và mã giảm giá đang chọn |
| Khuyến mãi | `coupons` | Giảm phần trăm, giảm tiền, miễn phí ship, mức tối thiểu, thời hạn |
| Đơn hàng | `orders`, `order_items` | Người mua, địa chỉ nhận, các dòng hàng và giá tại lúc đặt |
| Thanh toán | `payments` | COD/QR, số tiền, trạng thái và mã đối soát |
| Lịch sử | `order_status_history`, `inventory_movements` | Ai xử lý đơn, lý do và biến động số lượng kho |

Tiền dùng `DECIMAL(14,0)` vì giao diện hiện tính bằng đồng Việt Nam. Không dùng `FLOAT` cho giá. Số điện thoại là chuỗi để giữ số `0` đầu. Chuỗi dùng `utf8mb4`, thời gian lưu UTC; truy vấn báo cáo đổi sang UTC+07:00.

`products.rating` và `sold_count` giữ số liệu hiển thị có sẵn. Dự án chưa có chức năng gửi đánh giá, nên chưa tạo bảng đánh giá giả. `sold_count` tăng khi đặt và giảm khi hủy như logic hiện tại; đây không phải doanh thu đã thanh toán.

## Ánh xạ từ dữ liệu JavaScript

| Dữ liệu hiện tại | Thiết kế MySQL |
|---|---|
| `p.id`, `u.id` | `products.public_code`, `users.public_code`; khóa số nội bộ nằm ở `id` |
| `category`, `sub` | `categories` có quan hệ cha/con; view trả lại `category_code`, `subcategory_code` |
| `brand` | Khóa ngoại đến `brands` |
| `options`, `optLabel` | `product_options.value`, `products.option_label` |
| `colors`, `colorImages` | `product_colors.name`, `product_colors.image_url` |
| `image` | `products.main_image_url` |
| `stock` | Tổng tồn các SKU đang hoạt động, lấy qua `v_product_catalog.stock` |
| `oldPrice = 0` | `products.old_price = NULL` |
| Dòng giỏ gồm `pid + option + color` | Một `variant_id` duy nhất trong `cart_items` |
| `customer` và `items` của đơn | Cột người nhận trong `orders` và bản sao từng dòng trong `order_items` |
| `payment` | `payments.method`; trạng thái trả tiền tách riêng trạng thái giao hàng |

Giá là giá chung cho mọi SKU của một sản phẩm. Ảnh theo màu lấy từ `product_colors.image_url`, nếu rỗng thì dùng ảnh chính. Backend đã lưu ảnh tải lên thành tệp trong `backend/uploads/` và ghi đường dẫn, không ghi base64 vào cột URL. Cần sao lưu cả thư mục ảnh và MySQL.

**Tồn kho mẫu:** `02_seed.sql` cung cấp 159 SKU từ các tổ hợp size/màu, phân bổ tổng tồn ban đầu của 32 sản phẩm. Có SKU bằng 0. Đây là số liệu mô phỏng cho đồ án. Không tự đọc hoặc di chuyển dữ liệu đã sửa trong localStorage của trình duyệt.

Tài khoản mẫu có trong bộ seed; mật khẩu SQL dùng định dạng `$scrypt$N=16384,r=8,p=1$<salt-hex>$<hash-hex>`. Backend `security.js` xác thực bằng `scrypt` và so sánh thời gian cố định. Nếu người dùng đổi mật khẩu, phải dùng mật khẩu mới. Không đưa thông tin đăng nhập thật vào báo cáo Word.

`02_seed.sql` là dữ liệu mẫu độc lập để cài mới. Bộ dữ liệu JavaScript và công cụ sinh seed của phiên bản localStorage đã được gỡ. Khi dùng website, thêm/sửa sản phẩm qua trang quản trị để lưu trực tiếp vào MySQL; không nhập lại seed vào database đang có dữ liệu.

## Phân quyền được giữ lại

| Chức năng | Khách | Khách hàng | Nhân viên | Admin |
|---|:---:|:---:|:---:|:---:|
| Xem sản phẩm | Có | Có | Có | Có |
| Giỏ hàng | Có, theo token khách | Có, theo tài khoản | Không | Không |
| Đặt hàng | Cần đăng nhập khách hàng | Có | Không | Không |
| Đơn hàng của mình | Không | Có | Quản lý mọi đơn | Quản lý mọi đơn |
| Sửa hồ sơ/mật khẩu | Không | Có | Có | Có |
| Xem/duyệt/hoàn thành/hủy mọi đơn | Không | Không | Có | Có |
| Thêm/sửa/xóa sản phẩm, quản lý người dùng, xem toàn bộ nhật ký | Không | Không | Không | Có |

Nhân viên cũng bị trigger chặn tạo giỏ tài khoản và đặt đơn như Admin. Đổi tài khoản sang nhân viên sẽ xóa giỏ, giữ đơn lịch sử và thu hồi phiên. `order_status_history.changed_by` và `audit_logs.actor_id` lưu người thực hiện nghiệp vụ.

Vai trò `guest` dùng để khai báo quyền, không tạo một tài khoản khách trong `users`. Trigger chặn việc tạo/chuyển giỏ tài khoản và tạo đơn mới cho admin hoặc tài khoản không hoạt động. Nếu khách hàng cũ được nâng thành admin, đơn lịch sử vẫn được giữ và admin vẫn xử lý được trạng thái đơn; API không cho họ dùng giỏ cũ hoặc đặt đơn mới. Khi đăng nhập admin, không gộp và không xóa giỏ khách.

SQL không biết ai đang gọi API: backend phải lấy người dùng từ phiên hợp lệ, tra quyền và kiểm tra chủ sở hữu. Không nhận `user_id`, vai trò, giá, tổng tiền hoặc trạng thái thanh toán do trình duyệt gửi làm dữ liệu đáng tin. Việc quản lý vai trò, khóa tài khoản, xác nhận QR và quyền xem từng đơn phải kiểm tra ở API. Tài khoản MySQL của backend là tài khoản kỹ thuật riêng, khác các tài khoản mua hàng trong bảng `users`.

## Giao dịch đặt hàng và hủy đơn

Các bước dưới đây đã được triển khai trong `backend/services/order-service.js` và `cart-service.js`:

1. Mở transaction; khóa người dùng/giỏ, xác nhận tài khoản còn `active` và có quyền `order.place`.
2. Khóa các SKU theo thứ tự ID bằng `SELECT ... FOR UPDATE`; kiểm tra sản phẩm còn hoạt động, biến thể còn bán và số lượng đủ. Các luồng chỉnh kho cũng khóa SKU theo cùng thứ tự.
3. Đọc giá trong DB, kiểm tra mã giảm giá và thời hạn; tính tiền theo logic hiện có: ship 30.000đ, miễn ship khi tiền hàng đạt 500.000đ, trước khi trừ giảm giá. Các mức ship là cấu hình backend.
4. Tạo `orders`, `order_items`, một `payments` trạng thái `unpaid`, lịch sử `NULL → pending`, và các dòng kho `sale`; trừ tồn, tăng `sold_count`, xóa các dòng giỏ đã mua rồi commit.
5. Nếu bất kỳ bước nào lỗi, rollback toàn bộ. Khóa ngoại không tự tính tổng đơn, không tự trừ kho hoặc tạo lịch sử. Backend phải kiểm tra `subtotal = SUM(order_items.line_total)` và `payments.amount = orders.total_amount` trước commit.

`order_code` có chỉ mục duy nhất. Có thể tạo dạng `APX-YYYYMMDD-<UUID-random>` để tránh hai khách cùng được cấp một số đơn; không dùng `MAX(...) + 1` khi nhiều người đặt đồng thời. Ngày trong mã tính theo giờ Việt Nam. Nếu cần đúng số thứ tự theo ngày như bản demo, bổ sung bộ đếm ngày được khóa trong transaction.

Hủy đơn: khóa đơn, kiểm tra còn `pending` và người gọi là chủ đơn có `order.cancelOwn` hoặc admin có `order.manage`. Sau đó khóa SKU, hoàn tồn đúng một lần, giảm `sold_count`, đổi sang `cancelled` kèm `cancelled_at`, ghi lịch sử và biến động `cancellation` cùng transaction. Ràng buộc duy nhất trên `(order_id, variant_id, movement_type)` giúp chặn trùng sự kiện kho. Đơn đã thanh toán cần quy trình hoàn tiền, không tự coi là đã hoàn tiền khi vừa đổi trạng thái giao hàng.

Luồng trạng thái giữ như giao diện hiện tại:

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> shipping : Nhân viên hoặc Admin duyệt
    shipping --> completed : Nhân viên hoặc Admin hoàn thành
    pending --> cancelled : Chủ đơn, Nhân viên hoặc Admin hủy
```

Backend phải kiểm tra chuyển trạng thái và ghi `order_status_history` cùng transaction. CHECK của bảng lịch sử chặn cặp trạng thái không hợp lệ, nhưng không thay thế kiểm tra trạng thái hiện tại của `orders` khi có hai yêu cầu đồng thời. Với đơn hoàn thành, cập nhật `completed_at` trong cùng câu UPDATE.

Danh mục hiện chỉ có hai cấp; backend phải kiểm tra danh mục cha không phải chính nó, không có vòng lặp và không lồng cấp ba. Trước khi thêm/chỉnh dòng giỏ, kiểm tra giỏ thuộc phiên hiện tại, SKU còn hoạt động và số lượng hợp lệ. Giỏ không giữ chỗ tồn kho; phải kiểm tra lại khi đặt. Gộp giỏ khách vào tài khoản khách hàng trong transaction, xử lý dòng trùng bằng cộng số lượng và giới hạn theo tồn kho.

Phiên và token đặt lại mật khẩu lưu bản băm; backend tạo token ngẫu nhiên, kiểm tra hạn/thu hồi/số lần thử, vô hiệu hóa token sau sử dụng. Khi khóa hoặc xóa mềm người dùng, thu hồi phiên. Xóa mềm sản phẩm/biến thể không xóa dòng hàng lịch sử; các khóa ngoại mặc định từ chối xóa vật lý khi còn tham chiếu.

## Kiểm thử

Đã chạy thành công **36 kiểm tra trên MySQL 8.4.6**: nhập toàn bộ schema/seed, chạy các truy vấn mẫu, kiểm tra quan hệ SKU/sản phẩm, khóa ngoại và dữ liệu không hợp lệ, chặn mua hàng bằng Admin/Nhân viên, tính tiền và giữ đơn giá lịch sử, hoàn tồn khi hủy đơn. Kiểm thử sử dụng instance tạm; không nhập vào dịch vụ MySQL84 đang chạy.

Có thể chạy bộ kiểm tra bằng Node.js và thư mục cài MySQL:

```powershell
node database/verify-isolated.cjs 'C:\Program Files\MySQL\MySQL Server 8.4\bin'
```

Lệnh tạo một instance thử nghiệm trong thư mục tạm, chỉ bind `127.0.0.1` trên cổng riêng, nạp schema/seed và kiểm tra các ràng buộc, phân quyền, tổng tiền, bản sao đơn giá và hoàn kho. Root không mật khẩu chỉ tồn tại trong instance tạm này. Sau khi thành công, lệnh dừng và xóa instance tạm; nếu lỗi thì giữ log để kiểm tra. Lệnh không kết nối vào MySQL84 hoặc nhập dữ liệu vào schema đang dùng của bạn.

## Tài liệu MySQL

- [CHECK constraints trong MySQL 8.4](https://dev.mysql.com/doc/refman/8.4/en/create-table-check-constraints.html).
- [Khóa dòng bằng SELECT ... FOR UPDATE trong transaction](https://dev.mysql.com/doc/refman/8.4/en/innodb-locking-reads.html).
