# Sơ đồ cơ sở dữ liệu APEX SPORT

Sơ đồ gồm **23 bảng**; khóa chính là `id`, trừ bảng mã vai trò/quyền và bảng nối quyền. Bảng nền (`01_schema.sql`) có 21 bảng, gồm cả `audit_logs`. Hai bảng bổ sung sau: `user_addresses` (sổ địa chỉ, bản 06) và `product_reviews` (đánh giá sản phẩm, bản 11). Các bản 07–10 chỉ thêm cột (giao hàng, voucher kho, hạn thanh toán QR, hạng khách) nên không đổi số bảng.

```mermaid
erDiagram
    roles ||--o{ users : "vai trò"
    roles ||--o{ role_permissions : "được cấp"
    permissions ||--o{ role_permissions : "quyền"
    users ||--o{ user_sessions : "phiên đăng nhập"
    users o|--o{ audit_logs : "người thay đổi"
    users ||--o{ password_reset_tokens : "đặt lại mật khẩu"
    categories o|--o{ categories : "danh mục cha"
    categories ||--o{ products : "phân loại"
    brands ||--o{ products : "thương hiệu"
    products ||--o{ product_options : "size hoặc quy cách"
    products ||--o{ product_colors : "màu và ảnh"
    products ||--o{ product_variants : "SKU"
    product_options ||--o{ product_variants : "lựa chọn"
    product_colors ||--o{ product_variants : "màu"
    users o|--o| carts : "giỏ tài khoản"
    coupons o|--o{ carts : "mã đang chọn"
    carts ||--o{ cart_items : "dòng giỏ"
    product_variants ||--o{ cart_items : "SKU trong giỏ"
    users ||--o{ orders : "người đặt"
    coupons o|--o{ orders : "mã áp dụng"
    orders ||--o{ order_items : "chi tiết"
    product_variants ||--o{ order_items : "SKU đã đặt"
    orders ||--o| payments : "thanh toán"
    orders ||--o{ order_status_history : "lịch sử xử lý"
    users o|--o{ order_status_history : "người xử lý"
    product_variants ||--o{ inventory_movements : "biến động kho"
    orders o|--o{ inventory_movements : "đơn liên quan"
    users o|--o{ inventory_movements : "người thao tác"
    users ||--o{ user_addresses : "sổ địa chỉ"
    users ||--o{ product_reviews : "người đánh giá"
    products ||--o{ product_reviews : "được đánh giá"
    users o|--o{ orders : "shipper giao đơn"
```

- `carts.user_id` có thể rỗng với giỏ khách vãng lai; khi đó bắt buộc có `guest_token_hash` và hạn sử dụng. Mỗi tài khoản có tối đa một giỏ.
- `user_addresses`: mỗi tài khoản có nhiều địa chỉ; backend bảo đảm chỉ một địa chỉ mặc định (không phải ràng buộc SQL); khi đặt hàng, địa chỉ được sao vào `orders` nên sửa sổ địa chỉ không đổi đơn cũ.
- `product_reviews`: mỗi khách chỉ có một đánh giá cho mỗi sản phẩm (khóa duy nhất `user_id, product_id`), điểm 1–5; trạng thái `visible` hoặc `hidden` do Admin điều khiển. Chỉ khách đã nhận hàng mới được đánh giá (kiểm tra ở backend, không phải ràng buộc SQL).
- `orders.shipper_id` trỏ tới `users` (vai trò shipper), `NULL` khi đơn chưa giao cho ai.
- Mỗi SKU thuộc đúng một sản phẩm, một lựa chọn và một màu. Khóa ngoại ghép ngăn việc lấy size/màu của sản phẩm khác để tạo SKU.
- Sản phẩm không có size hoặc màu vẫn có bản ghi lựa chọn/màu với chuỗi rỗng để tạo được một SKU mặc định.
- Một đơn hợp lệ cần ít nhất một dòng hàng và một bản ghi thanh toán. API tạo chúng cùng giao dịch; sơ đồ thể hiện số lượng tối thiểu mà khóa ngoại thực sự đảm bảo.
- Đơn hàng lưu bản sao tên, SKU, size, màu, ảnh và đơn giá trong `order_items`; lưu địa chỉ nhận trong `orders`. Sửa hồ sơ hoặc sản phẩm sẽ không làm thay đổi các bản sao này.
- Xóa sản phẩm/tài khoản trong giao diện quản trị sẽ được triển khai bằng đổi trạng thái sang `deleted`, giữ lịch sử đơn và kho.
