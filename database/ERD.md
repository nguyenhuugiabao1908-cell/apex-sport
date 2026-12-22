# Sơ đồ cơ sở dữ liệu APEX SPORT

Sơ đồ gồm 21 bảng; khóa chính là `id`, trừ bảng mã vai trò/quyền và bảng nối quyền. Bảng lịch sử chung `audit_logs` được bổ sung ngày 06/11/2026.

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
```

- `carts.user_id` có thể rỗng với giỏ khách vãng lai; khi đó bắt buộc có `guest_token_hash` và hạn sử dụng. Mỗi tài khoản có tối đa một giỏ.
- Mỗi SKU thuộc đúng một sản phẩm, một lựa chọn và một màu. Khóa ngoại ghép ngăn việc lấy size/màu của sản phẩm khác để tạo SKU.
- Sản phẩm không có size hoặc màu vẫn có bản ghi lựa chọn/màu với chuỗi rỗng để tạo được một SKU mặc định.
- Một đơn hợp lệ cần ít nhất một dòng hàng và một bản ghi thanh toán. API tạo chúng cùng giao dịch; sơ đồ thể hiện số lượng tối thiểu mà khóa ngoại thực sự đảm bảo.
- Đơn hàng lưu bản sao tên, SKU, size, màu, ảnh và đơn giá trong `order_items`; lưu địa chỉ nhận trong `orders`. Sửa hồ sơ hoặc sản phẩm sẽ không làm thay đổi các bản sao này.
- Xóa sản phẩm/tài khoản trong giao diện quản trị sẽ được triển khai bằng đổi trạng thái sang `deleted`, giữ lịch sử đơn và kho.
