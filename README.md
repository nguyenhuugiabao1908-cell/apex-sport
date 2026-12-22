<div align="center">

<img src="docs/banner.svg" alt="APEX SPORT — Website cửa hàng thể thao tổng hợp" width="100%">

<br>

<img src="https://img.shields.io/badge/Node.js-24-7c3aed?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js 24">
<img src="https://img.shields.io/badge/Express-5-8b5cf6?style=for-the-badge&logo=express&logoColor=white" alt="Express 5">
<img src="https://img.shields.io/badge/MySQL-8.4-a855f7?style=for-the-badge&logo=mysql&logoColor=white" alt="MySQL 8.4">
<img src="https://img.shields.io/badge/JavaScript-Vanilla-c084fc?style=for-the-badge&logo=javascript&logoColor=white" alt="JavaScript">
<img src="https://img.shields.io/badge/Tailwind-CSS-d946ef?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS">

<br><br>

**[Mở website](#mở-website-trên-máy-này)** &nbsp;·&nbsp; **[Dữ liệu](#dữ-liệu-được-lưu-vào-đâu)** &nbsp;·&nbsp; **[Tài khoản & quyền](#tài-khoản-và-quyền)** &nbsp;·&nbsp; **[Nghiệp vụ](#nghiệp-vụ)** &nbsp;·&nbsp; **[Tra cứu code](#tra-cứu-code-theo-chức-năng)** &nbsp;·&nbsp; **[Kiểm thử](#kiểm-thử)**

<img src="docs/divider.svg" alt="" width="100%">

</div>

## ✨ Điểm nổi bật

| | |
|---|---|
| 🛍️ **Mua sắm đầy đủ** | Tìm kiếm gợi ý, lọc theo danh mục/thương hiệu/giá, giỏ hàng, Mua ngay, voucher, thanh toán COD hoặc QR |
| 🚚 **Quy trình giao hàng** | Đơn hàng đi qua các bước xác nhận → bàn giao vận chuyển → Shipper giao, chụp ảnh xác nhận → khách xác nhận |
| 🏅 **Hạng khách hàng** | Tự động lên hạng theo số tiền đã chi tiêu, mỗi bậc giảm thêm 5% |
| 🛡️ **Phân quyền & nhật ký** | Admin, Nhân viên, Shipper, Khách hàng; mọi thao tác thêm/sửa/xóa đều ghi lại dữ liệu trước và sau |
| 📊 **Quản trị & thống kê** | Biểu đồ doanh số 7 ngày / 1 tháng / 1 năm, trang thống kê, xuất Excel |
| 🤖 **Trợ lý chat** | Trả lời về cửa hàng ngay trên web; Admin có thể gắn thêm API key miễn phí để trả lời tự nhiên hơn |

## 🖼️ Giao diện

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/trang-chu.jpg" alt="Trang chủ" width="100%"><br><sub><b>Trang chủ</b></sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/cua-hang.jpg" alt="Cửa hàng" width="100%"><br><sub><b>Cửa hàng</b></sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/tro-ly-chat.jpg" alt="Trợ lý chat" width="100%"><br><sub><b>Trợ lý chat của cửa hàng</b></sub></td>
    <td align="center"><img src="docs/screenshots/quan-tri-tong-quan.jpg" alt="Quản trị - Tổng quan" width="100%"><br><sub><b>Quản trị — Tổng quan</b></sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/quan-tri-thong-ke.jpg" alt="Quản trị - Thống kê" width="100%"><br><sub><b>Quản trị — Thống kê</b></sub></td>
    <td align="center"><img src="docs/screenshots/quan-tri-nguoi-dung.jpg" alt="Quản trị - Người dùng" width="100%"><br><sub><b>Quản trị — Người dùng & hạng</b></sub></td>
  </tr>
</table>

<sub>Ảnh chụp từ dữ liệu mẫu trên cơ sở dữ liệu tạm, không chứa thông tin khách hàng thật.</sub>

## 🧩 Công nghệ

| Lớp | Công nghệ |
|---|---|
| Giao diện | HTML, JavaScript thuần, Tailwind CSS |
| Backend | Node.js 24, Express 5 (API REST, phân quyền theo vai trò) |
| Cơ sở dữ liệu | MySQL 8.4 — 23 bảng, 2 view, ràng buộc khóa ngoại |
| Kiểm thử | `node:test` trên MySQL tạm + trình duyệt Chrome không giao diện |

<div align="center"><img src="docs/divider.svg" alt="" width="100%"></div>

## 📖 Giới thiệu

Website đã sử dụng **backend Node.js/Express và MySQL**. Thao tác tạo/sửa/xóa gửi qua API và lưu vào database `apex_sport`, thay cho localStorage.

Đồ án chạy **cục bộ trên máy**, theo luồng **trình duyệt → backend Node.js → MySQL**. Ảnh tải lên lưu tại `backend/uploads/`; dữ liệu trong MySQL vẫn giữ lại khi đóng trình duyệt hoặc khởi động lại backend.

Admin có mục **Lịch sử thay đổi** để xem người thực hiện, thời gian và dữ liệu trước/sau khi thêm/sửa/xóa. Database có **23 bảng và 2 view**. Số liệu và câu lệnh dùng cho báo cáo: [database/BAO_CAO.md](database/BAO_CAO.md). Database cũ cần nhấp đúp `UPGRADE_DATABASE.cmd` một lần. Chi tiết và SQL tra cứu: [database/LICH_SU_THAY_DOI.md](database/LICH_SU_THAY_DOI.md).

Đã có vai trò **Nhân viên bán hàng** và tài khoản mẫu `nhanvien`. Nhân viên tra cứu sản phẩm và xử lý đơn; Admin quản lý sản phẩm/tài khoản và xem toàn bộ nhật ký. Bảng quyền đầy đủ: [database/PHAN_QUYEN.md](database/PHAN_QUYEN.md).

## Mở website trên máy này

1. Đảm bảo dịch vụ **MySQL84** đang chạy.
2. Nhấp đúp **`START_WEBSITE.cmd`** để chạy backend ở nền và mở trình duyệt.
3. Sử dụng **http://127.0.0.1:3000/**. Khi khởi động lại máy, chạy lại tệp trên.

Máy hiện tại đã có thư viện và cấu hình trong `.env`. Không cần nhập lại mật khẩu root mỗi lần mở website. Có thể chạy `npm.cmd start` trong terminal; giữ terminal mở nếu dùng cách này. Không chạy hai server cùng cổng 3000.

Live Server cổng 5500 hoặc mở trực tiếp `index.html` sẽ chuyển sang địa chỉ backend. Trang vẫn cần Internet để tải Tailwind, font và ảnh mẫu bên ngoài.

## Dữ liệu được lưu vào đâu?

| Thao tác website | Bảng MySQL |
|---|---|
| Đăng ký, sửa hồ sơ, đổi mật khẩu | `users` |
| Đăng nhập, đăng xuất, ghi nhớ | `user_sessions` |
| Xin mã/đặt lại mật khẩu | `password_reset_tokens` |
| Thêm/sửa/xóa sản phẩm và size/màu | `products`, `brands`, `product_options`, `product_colors`, `product_variants` |
| Admin thêm/sửa/xóa danh mục, thương hiệu | `categories`, `brands` |
| Đánh giá sản phẩm (viết, sửa, ẩn, xóa) | `product_reviews` |
| Admin tạo, sửa tài khoản | `users` |
| Thêm giỏ, sửa số lượng, xóa dòng, áp mã | `carts`, `cart_items`; tham chiếu `coupons` |
| Đặt hàng | `orders`, `order_items`, `payments`, `order_status_history`, `inventory_movements`; trừ tồn SKU |
| Hủy đơn | `orders`, `order_status_history`, `inventory_movements`; hoàn tồn SKU |
| Admin chuyển trạng thái đơn | `orders`, `order_status_history` |
| Admin cấp quyền, khóa/xóa tài khoản | `users`, thu hồi `user_sessions` |

Các thao tác **nhấn lưu/gửi hợp lệ** mới ghi dữ liệu nghiệp vụ. Gõ dở trong form, xem ảnh, tìm kiếm và đổi bộ lọc không tạo bản ghi nghiệp vụ.

Trong Workbench: mở kết nối → Schemas → `apex_sport` → Tables → nhấp phải bảng → **Select Rows - Limit 1000**. Sau khi thao tác trên website, chạy lại truy vấn để xem dữ liệu mới; lưới kết quả cũ không tự cập nhật.

```sql
USE apex_sport;
SELECT public_code, full_name, email, role_code, status FROM users ORDER BY id DESC;
SELECT public_code, name, price, status FROM products ORDER BY id DESC;
SELECT * FROM v_product_catalog;
SELECT id, order_code, status, total_amount, created_at FROM orders ORDER BY id DESC;
SELECT * FROM order_items ORDER BY id DESC;
SELECT * FROM inventory_movements ORDER BY id DESC;
```

Không tự nhập dữ liệu đã sửa trong localStorage của phiên bản cũ. Database hiện tại được giữ lại; backend không chạy lại seed hoặc xóa bảng khi khởi động.

Dữ liệu mẫu cài mới được giữ trong `database/02_seed.sql`; bộ dữ liệu JavaScript cũ đã được gỡ để tránh trùng lặp.

## Tài khoản và quyền

Dùng tài khoản đã có hoặc đăng ký khách hàng mới. Mật khẩu Admin cục bộ giữ nguyên; mật khẩu từng nhập trong bước thiết lập cloud không thay đổi tài khoản trên máy.

| Chức năng | Khách vãng lai | Khách hàng | Nhân viên | Admin |
|---|:---:|:---:|:---:|:---:|
| Xem, lọc, tìm sản phẩm | Có | Có | Có | Có |
| Giỏ và mã giảm giá | Có | Có | Không | Không |
| Đặt hàng | Cần đăng nhập | Có | Không | Không |
| Xem/hủy đơn Chờ duyệt của mình | Không | Có | Quản lý mọi đơn | Quản lý mọi đơn |
| Sửa hồ sơ, đổi mật khẩu | Không | Có | Có | Có |
| Xem, duyệt, hoàn thành, hủy mọi đơn | Không | Không | Có | Có |
| Thêm/sửa/xóa sản phẩm, danh mục, thương hiệu; quản lý tài khoản; xem toàn bộ nhật ký; thống kê, xuất Excel | Không | Không | Không | Có |
| Viết, sửa, xóa đánh giá của mình (sau khi nhận hàng) | Không | Có | Không | Không |
| Ẩn, hiện, xóa mọi đánh giá | Không | Không | Không | Có |

Backend kiểm tra `role_permissions` và chủ sở hữu đơn. Admin không tự khóa/xóa/hạ quyền chính mình. Khóa, xóa hoặc đổi vai trò thu hồi phiên của tài khoản được thay đổi. Xóa mềm sản phẩm/tài khoản để giữ lịch sử đơn.

## Nghiệp vụ

- Tồn theo SKU (size/màu). Giỏ không giữ chỗ; backend kiểm tra lại khi đặt hàng.
- Form sản phẩm nhập **tổng tồn**: tạo mới hoặc đổi tổng tồn/tổ hợp sẽ chia đều cho các tổ hợp, dư vào SKU đầu. Sửa giá/ảnh, giữ nguyên tổng tồn và tổ hợp sẽ giữ tồn từng SKU.
- Đặt hàng dùng transaction: đọc giá MySQL, tính mã giảm giá/phí ship, ghi đơn/chi tiết/thanh toán, trừ kho, ghi biến động, xóa giỏ rồi commit. Lỗi rollback toàn bộ.
- Trạng thái: **Chờ xác nhận → Đang chuẩn bị hàng → Đã bàn giao vận chuyển → Đang giao → Đã giao**. Chỉ hủy khi Chờ xác nhận hoặc Đang thanh toán và chưa trả tiền; hoàn kho một lần.
- **Hạng khách hàng** theo tổng tiền đơn đã giao, giảm 0/5/10/15/20%; Admin có thể chọn hạng tay.
- Vai trò **Nhân viên giao hàng** (`shipper`) nhận đơn và gửi ảnh xác nhận giao.
- Ship 30.000đ; miễn từ 500.000đ tiền hàng trước giảm giá. Mã giảm giá đọc từ `coupons`.
- **QR**: tạo mã VietQR, đơn chờ thanh toán 10 phút; xác nhận thật cần token SePay, khi demo dùng chức năng giả lập.
- **Quên mật khẩu là demo cục bộ** (`DEMO_RESET_CODES=true`): mã hiện tại giao diện, chưa gửi email/SMS. Backend/MySQL kiểm tra mã băm, hạn 5 phút, tối đa 5 lần sai.

- **Trợ lý cửa hàng** (nút chat góc phải dưới): mặc định trả lời theo quy tắc. Muốn dùng AI: đăng nhập Admin → mở chat → nút bánh răng → chọn Google Gemini, Groq hoặc OpenRouter, dán API key, bấm **Kiểm tra kết nối** rồi **Lưu**. Key lưu ở `backend/runtime/chat-ai.json`; **không nộp kèm hoặc đưa tệp này lên Git**. Thông tin liên hệ của trợ lý khai báo ở `STORE_INFO` (`js/features/chatbot.js`) và `STORE_FACTS` (`backend/services/chat-service.js`); đổi ở chân trang thì đổi cả hai.

## Cấu trúc và cài trên máy khác

```text
index.html                 Khung HTML, thứ tự nạp JavaScript
css/style.css              Kiểu dáng website
js/
  core/                    Cấu hình giao diện, state, API, nạp dữ liệu, khởi tạo
  ui/                      Header, ảnh, modal, carousel, hiệu ứng dùng chung
  features/                Tài khoản, phân quyền, giỏ, thanh toán, cửa hàng, Admin, sự kiện
backend/
  server.js                Điểm chạy backend: nạp .env, kiểm tra MySQL, mở cổng 3000
  app.js                   Các API HTTP, middleware, phục vụ giao diện
  config/index.js          Kiểm tra cấu hình và khởi tạo ứng dụng
  database/db.js           Kết nối MySQL, transaction, commit, rollback
  security/index.js        Mật khẩu băm, validation, kiểm tra quyền
  services/                Nghiệp vụ auth, cart, product, order, audit
  repositories/            Truy vấn đọc dữ liệu, chuyển dữ liệu trả về giao diện
  scripts/                 Cài tài khoản kết nối và tài khoản nhân viên mẫu
  test/                    Kiểm thử API và Chrome trên database tạm
  uploads/                 Ảnh người dùng tải lên; giữ khi sao lưu
  runtime/                 PID và log backend tự tạo khi chạy
database/                  Schema, seed, migration, truy vấn mẫu, tài liệu và diagrams/
node_modules/              Thư viện npm, không sửa thủ công
.env                       Cấu hình riêng, không công khai hoặc đưa lên Git
START_WEBSITE.cmd          Nhấp đúp để chạy website như trước
```

### Tra cứu code theo chức năng

| Muốn tìm phần nào? | Giao diện | Backend / SQL |
|---|---|---|
| Kết nối MySQL | `js/core/api.js` gửi HTTP, không kết nối SQL trực tiếp | `backend/database/db.js`, `backend/config/index.js`, `.env` |
| Đăng nhập, đăng ký, hồ sơ, phân quyền | `js/features/account.js`, `js/features/auth.js` | `backend/services/auth-service.js`, `backend/security/index.js` |
| Thêm/sửa/xóa sản phẩm | `js/features/admin.js`, `js/ui/images.js` | `backend/services/product-service.js` |
| Danh mục, thương hiệu, tạo/sửa tài khoản | `js/features/crud-admin.js` | `backend/services/catalog-service.js`, `auth-service.js` |
| Đánh giá sản phẩm | `js/features/reviews.js` | `backend/services/review-service.js`, `database/11_product_reviews.sql` |
| Thống kê, xuất Excel | `js/features/reports.js` | `backend/services/report-service.js`, `xlsx.js` |
| Trợ lý cửa hàng (chatbot) | `js/features/chatbot.js`, `chat-settings.js` | `backend/services/chat-service.js` |
| Giỏ hàng, mã giảm giá | `js/features/cart.js` | `backend/services/cart-service.js` |
| Đặt/hủy/duyệt đơn, tồn kho | `js/features/checkout.js`, `js/features/admin.js` | `backend/services/order-service.js` |
| Lịch sử trước/sau | `js/features/admin.js` | `backend/services/audit-service.js`, bảng `audit_logs` |
| Tìm/lọc sản phẩm, trang chủ | `js/features/shop.js`, `js/features/home.js`, `js/ui/header.js` | `backend/repositories/repository.js` |
| Bắt sự kiện nút bấm và form | `js/features/events.js` | API tương ứng trong `backend/app.js` |
| Cấu trúc bảng/quan hệ | — | `database/01_schema.sql`, `database/diagrams/` |

Luồng đọc code: `index.html` → `js/core/main.js` → sự kiện trong `js/features/events.js` → `js/core/api.js` → `backend/app.js` → service/repository → `backend/database/db.js` → MySQL. Các tệp đã được nhóm vào thư mục; thứ tự chạy script và nghiệp vụ được giữ nguyên.

Cần Node.js 24, MySQL 8.4. Chạy `npm.cmd install`, nhập schema/seed theo [hướng dẫn database](database/README.md), rồi:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File backend/scripts/setup-db.ps1
npm.cmd start
```

**Cài mới trên máy khác:** sau khi nhập schema/seed, nhấp đúp `UPGRADE_DATABASE.cmd` một lần để có đủ 23 bảng (địa chỉ, giao hàng, voucher, QR, hạng khách, đánh giá). Bỏ qua bước này thì một số chức năng sẽ không chạy. API key của trợ lý AI phải gắn lại trên máy mới.

`setup-db.ps1` hỏi mật khẩu root tại máy để tạo tài khoản kỹ thuật riêng chỉ có quyền dữ liệu trên `apex_sport`; không lưu mật khẩu root. Khi `.env` đã có, script giữ nguyên cấu hình. Sao lưu/chuyển máy cần sao lưu cả database và `backend/uploads/`.

## Kiểm thử

```powershell
npm.cmd test
# Thêm kiểm thử giao diện bằng Chrome chạy ẩn:
$env:APEX_BROWSER_TEST = '1'
npm.cmd test
```

Kiểm thử tạo MySQL tạm ở cổng riêng, không đọc `.env` và không thay đổi database đồ án. Mặc định MySQL 8.4 và Chrome dùng đường dẫn cài chuẩn trên Windows; đổi bằng `MYSQL_TEST_BIN`, `CHROME_TEST_BIN` nếu cần.

Chi tiết API: [backend/README.md](backend/README.md). Tài liệu bảng cho Word: [database/WORD_DATABASE.md](database/WORD_DATABASE.md).
