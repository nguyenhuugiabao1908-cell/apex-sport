# Backend APEX SPORT

Node.js + Express 5 + mysql2. Entry point `server.js`, cấu hình `.env` ở gốc; API và frontend dùng chung origin **http://127.0.0.1:3000/**. Chạy `npm.cmd start` hoặc `START_WEBSITE.cmd`.

Vai trò Nhân viên bán hàng (`staff`) được hỗ trợ cùng Khách hàng và Admin. Nâng cấp database cũ/tạo tài khoản mẫu: `npm.cmd run setup:staff`. Chi tiết: [PHAN_QUYEN.md](../database/PHAN_QUYEN.md).

## API đã nối với giao diện

Yêu cầu ghi gửi JSON và header `X-Apex-Request: 1`. Cookie phiên tự gửi cùng origin. Backend từ chối Origin bên ngoài; không bật CORS. Lỗi trả `{ok:false,msg,field?}` và HTTP status phù hợp.

| Phương thức, đường dẫn | Nghiệp vụ, quyền |
|---|---|
| GET `/api/health` | Kiểm tra kết nối MySQL |
| GET `/api/bootstrap` | Sản phẩm, quyền, mã giảm giá, giỏ theo phiên, hồ sơ và đơn của mình; Admin nhận dữ liệu quản trị |
| GET `/api/admin/audit-logs` | Lịch sử trước/sau; chỉ Admin, lọc `type`, phân trang `before`, tối đa 50 dòng |
| GET `/api/admin/reports?from=&to=` | Thống kê đơn đã giao; ngày dạng `YYYY-MM-DD` giờ Việt Nam; quyền `audit.view` |
| GET `/api/admin/reports/export?from=&to=` | Tải file `.xlsx`; quyền `audit.view` |
| POST `/api/chat` | `{question,history}`; hỏi trợ lý AI, ai cũng dùng được, tối đa 20 câu/5 phút |
| GET, PUT `/api/admin/chat-ai` | Xem, lưu cấu hình AI `{provider,model,apiKey,enabled,removeKey}`; chỉ Admin, không trả lại key |
| POST `/api/admin/chat-ai/models`, `/test` | Lấy danh sách model, thử kết nối; chỉ Admin |
| POST `/api/auth/register` | `{name,email,phone,password}`; luôn tạo Khách hàng, gộp giỏ khách |
| POST `/api/auth/login` | `{identifier,password,remember}`; cấp cookie phiên |
| POST `/api/auth/logout` | Thu hồi phiên hiện tại |
| POST `/api/auth/reset-request` | `{email}`; xin mã khôi phục demo cục bộ |
| POST `/api/auth/reset-password` | `{email,code,newPassword}`; mã dùng một lần, thu hồi phiên cũ |
| PUT `/api/profile` | `{name,phone,address}`; tài khoản hiện tại |
| PUT `/api/password` | `{oldPassword,newPassword}`; thu hồi các phiên khác |
| POST `/api/cart/items` | `{pid,option,color,qty}`; Khách/Khách hàng, kiểm tra SKU và tồn |
| PUT `/api/cart/items` | `{key,qty}`; `key` là ID SKU, chỉ sửa giỏ hiện tại |
| DELETE `/api/cart/items` | `{key}`; xóa dòng giỏ |
| DELETE `/api/cart` | Xóa giỏ và mã giảm giá |
| PUT `/api/cart/coupon` | `{code}`; `null` để gỡ mã |
| POST `/api/orders` | `{customer:{name,phone,email,address,note},payment}`; Khách hàng, COD hoặc QR |
| GET `/api/orders/:id` | Chủ đơn hoặc Nhân viên/Admin; trả thêm lịch sử trạng thái |
| POST `/api/orders/:id/action` | `{action:'cancel'}` cho chủ đơn/Nhân viên/Admin; hoặc `{action:'advance',expectedStatus}` cho Nhân viên/Admin |
| POST `/api/admin/products` | Tạo sản phẩm; Admin |
| PUT `/api/admin/products/:code` | Sửa sản phẩm; Admin |
| DELETE `/api/admin/products/:code` | Xóa mềm sản phẩm, bỏ khỏi giỏ; Admin |
| POST `/api/admin/users` | `{name,email,phone,password,role}`; Admin tạo tài khoản |
| PUT `/api/admin/users/:code` | `{name,email,phone}`; Admin sửa thông tin |
| POST, PUT, DELETE `/api/admin/categories[/:id]` | `{name,parentId,icon,description,isActive}`; quyền `product.manage` |
| POST, PUT, DELETE `/api/admin/brands[/:id]` | `{name}`; quyền `product.manage` |
| GET `/api/products/:code/reviews` | Đánh giá đang hiện, kèm đánh giá của mình |
| PUT `/api/products/:code/reviews` | `{rating,comment}`; khách đã nhận hàng, tạo hoặc sửa |
| DELETE `/api/reviews/:id` | Chủ đánh giá hoặc Admin |
| PUT `/api/admin/reviews/:id` | `{status:'visible'\|'hidden'}`; Admin |
| POST `/api/admin/users/:code/action` | `{action:'role',role}`, `{action:'status',status}` hoặc `{action:'delete'}`; Admin, không tự thao tác chính mình |

Body sản phẩm: `name,brand,category,sub,price,oldPrice,stock,options[],colors[],optLabel,image,colorImages{},description,featured`. Ảnh nhận JPEG/PNG/WebP base64, URL HTTP/HTTPS hoặc đường dẫn ảnh đã tải lên. Ảnh mới lưu thành tệp UUID tại `backend/uploads/`; database chỉ lưu đường dẫn. Sau khi API ghi thành công, frontend đọc lại `/api/bootstrap` trước khi báo thành công.

## Xác thực và lưu trữ

Nhật ký thay đổi ghi cùng transaction nghiệp vụ trong `audit_logs`, xem qua tab **Lịch sử thay đổi** của Admin. Không lưu mật khẩu/token. Phạm vi và migration: [hướng dẫn lịch sử](../database/LICH_SU_THAY_DOI.md).

- Mật khẩu scrypt với salt riêng, tương thích tài khoản seed. API không trả password hash.
- Cookie `apex_sid`, `apex_guest`: HttpOnly, SameSite=Lax. Database chỉ lưu SHA-256 của chuỗi phiên ngẫu nhiên. Phiên thường 1 ngày, ghi nhớ 30 ngày; giỏ khách 30 ngày.
- Đăng nhập Khách hàng gộp giỏ theo SKU, giới hạn tồn kho. Nhân viên/Admin không có giỏ, không nhận giỏ khách.
- Quyền lấy từ MySQL, kiểm tra lại trạng thái tài khoản trước khi ghi. Đơn chỉ được truy cập bởi chủ đơn hoặc người có `order.manage` (Nhân viên/Admin); không tin vai trò, chủ đơn, giá hay tổng tiền do trình duyệt gửi.
- Transaction bao quanh ghi đơn, biến động tồn, trạng thái và gộp giỏ. Tranh chấp dữ liệu trả 409 để tải lại/thử lại.
- SQL dùng tham số. Server chỉ phục vụ index, js, css, uploads và API; không công khai `.env`, dump SQL, log hoặc source backend.
- Backend chỉ lắng nghe trên địa chỉ loopback; MySQL cũng dùng trên máy. Đồ án không cần Vercel/Aiven, DNS hay kho ảnh cloud. Ảnh tải lên lưu tại `backend/uploads/`.

## Giới hạn nghiệp vụ

QR và mã khôi phục hiển thị tại chỗ là demo; chưa có gửi email, webhook ngân hàng, xác nhận thu tiền hay hoàn tiền. Backend lưu COD/QR và bản ghi `unpaid`. Trạng thái giao hàng và thanh toán tách riêng. Có API thêm/sửa/xóa voucher (`/api/admin/vouchers`). Đổi hạng khách: POST `/api/admin/users/:code/action` với `{action:'tier',tier:0..4|null}`. Form sản phẩm nhập tổng tồn, chia đều khi đổi tồn/tổ hợp; giữ nguyên từng SKU khi chỉ sửa nội dung/giá.

Xem [hướng dẫn dự án](../README.md), [schema](../database/README.md). Tài liệu UML cũ cần đối chiếu lại theo backend mới trước khi đưa vào Word.
