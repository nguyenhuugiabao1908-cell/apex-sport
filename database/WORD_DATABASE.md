# Cấu trúc database APEX SPORT đã tạo trên MySQL

Database: **apex_sport**. MySQL: **8.4.6**.

Cập nhật ngày 22/12/2026: **23 bảng**, 2 view, 4 trigger, sau khi chạy `01_schema.sql`, `02_seed.sql` và các bản nâng cấp `04` đến `11`. Hai bảng thêm so với bản 21 bảng là `user_addresses` (sổ địa chỉ, bản 06) và `product_reviews` (đánh giá sản phẩm, bản 11). Các bản 07, 08, 09, 10 thêm cột vào bảng `orders`, `order_status_history`, `coupons`, `users`.

Số dòng ghi bên dưới là của **dữ liệu mẫu cài mới** (32 sản phẩm, 159 biến thể); database đang dùng sẽ có số dòng khác.

Chỉ xuất cấu trúc và số lượng dòng, không xuất mật khẩu, hash, token hoặc dữ liệu cá nhân.

Tài liệu liên quan: [Lịch sử thay đổi](LICH_SU_THAY_DOI.md), [Phân quyền](PHAN_QUYEN.md), [Sơ đồ ERD](ERD.md).

## Bảng audit_logs (0 dòng)

| Thuộc tính | Kiểu dữ liệu | Cho phép NULL | Khóa | Bổ sung | Mô tả |
|---|---|---|---|---|---|
| id | bigint unsigned | NO | PRI | auto_increment |  |
| actor_id | bigint unsigned | YES | MUL |  |  |
| actor_name | varchar(120) | NO |  |  |  |
| action | varchar(40) | NO |  |  |  |
| entity_type | varchar(40) | NO | MUL |  |  |
| entity_id | varchar(80) | NO |  |  |  |
| entity_label | varchar(255) | NO |  |  |  |
| before_data | json | YES |  |  |  |
| after_data | json | YES |  |  |  |
| changes | json | NO |  |  |  |
| created_at | datetime(3) | NO | MUL | DEFAULT_GENERATED |  |

## Bảng brands (11 dòng)

| Thuộc tính | Kiểu dữ liệu | Cho phép NULL | Khóa | Bổ sung | Mô tả |
|---|---|---|---|---|---|
| id | smallint unsigned | NO | PRI | auto_increment |  |
| name | varchar(100) | NO | UNI |  |  |
| is_active | tinyint(1) | NO |  |  |  |

## Bảng cart_items (0 dòng)

| Thuộc tính | Kiểu dữ liệu | Cho phép NULL | Khóa | Bổ sung | Mô tả |
|---|---|---|---|---|---|
| id | bigint unsigned | NO | PRI | auto_increment |  |
| cart_id | bigint unsigned | NO | MUL |  |  |
| variant_id | bigint unsigned | NO | MUL |  |  |
| quantity | int unsigned | NO |  |  |  |
| created_at | datetime(3) | NO |  | DEFAULT_GENERATED |  |
| updated_at | datetime(3) | NO |  | DEFAULT_GENERATED on update CURRENT_TIMESTAMP(3) |  |

## Bảng carts (0 dòng)

| Thuộc tính | Kiểu dữ liệu | Cho phép NULL | Khóa | Bổ sung | Mô tả |
|---|---|---|---|---|---|
| id | bigint unsigned | NO | PRI | auto_increment |  |
| user_id | bigint unsigned | YES | UNI |  |  |
| guest_token_hash | binary(32) | YES | UNI |  |  |
| coupon_id | bigint unsigned | YES | MUL |  |  |
| expires_at | datetime(3) | YES | MUL |  | Required for guest carts |
| created_at | datetime(3) | NO |  | DEFAULT_GENERATED |  |
| updated_at | datetime(3) | NO |  | DEFAULT_GENERATED on update CURRENT_TIMESTAMP(3) |  |

## Bảng categories (12 dòng)

| Thuộc tính | Kiểu dữ liệu | Cho phép NULL | Khóa | Bổ sung | Mô tả |
|---|---|---|---|---|---|
| id | smallint unsigned | NO | PRI | auto_increment |  |
| parent_id | smallint unsigned | YES | MUL |  |  |
| code | varchar(50) | NO | UNI |  | giay, dungcu, dungcu.ta, phukien.khac... |
| name | varchar(120) | NO |  |  |  |
| description | varchar(500) | NO |  |  |  |
| icon | varchar(60) | NO |  |  |  |
| sort_order | smallint unsigned | NO |  |  |  |
| is_active | tinyint(1) | NO |  |  |  |

## Bảng coupons (3 dòng)

| Thuộc tính | Kiểu dữ liệu | Cho phép NULL | Khóa | Bổ sung | Mô tả |
|---|---|---|---|---|---|
| id | bigint unsigned | NO | PRI | auto_increment |  |
| code | varchar(40) | NO | UNI |  |  |
| label | varchar(255) | NO |  |  |  |
| discount_type | enum('percent','fixed','ship') | NO |  |  |  |
| value | decimal(14,0) | NO |  |  |  |
| min_order_amount | decimal(14,0) | NO |  |  |  |
| is_public | tinyint(1) | NO |  |  | TRUE = shown publicly; FALSE = secret code |
| usage_limit | int unsigned | YES |  |  | NULL = unlimited accounts; >0 = max total redemptions |
| starts_at | datetime(3) | YES |  |  |  |
| expires_at | datetime(3) | YES |  |  |  |
| is_active | tinyint(1) | NO |  |  |  |

## Bảng inventory_movements (157 dòng)

| Thuộc tính | Kiểu dữ liệu | Cho phép NULL | Khóa | Bổ sung | Mô tả |
|---|---|---|---|---|---|
| id | bigint unsigned | NO | PRI | auto_increment |  |
| variant_id | bigint unsigned | NO | MUL |  |  |
| order_id | bigint unsigned | YES | MUL |  |  |
| changed_by | bigint unsigned | YES | MUL |  |  |
| movement_type | enum('initial','adjustment','sale','cancellation') | NO |  |  |  |
| quantity_delta | int | NO |  |  |  |
| stock_after | int unsigned | NO |  |  |  |
| note | varchar(500) | NO |  |  |  |
| created_at | datetime(3) | NO |  | DEFAULT_GENERATED |  |

## Bảng order_items (0 dòng)

| Thuộc tính | Kiểu dữ liệu | Cho phép NULL | Khóa | Bổ sung | Mô tả |
|---|---|---|---|---|---|
| id | bigint unsigned | NO | PRI | auto_increment |  |
| order_id | bigint unsigned | NO | MUL |  |  |
| variant_id | bigint unsigned | NO | MUL |  |  |
| product_code | varchar(40) | NO |  |  |  |
| product_name | varchar(255) | NO |  |  |  |
| sku | varchar(80) | NO |  |  |  |
| option_value | varchar(80) | NO |  |  |  |
| color_name | varchar(80) | NO |  |  |  |
| image_url | varchar(2048) | YES |  |  |  |
| unit_price | decimal(14,0) | NO |  |  |  |
| quantity | int unsigned | NO |  |  |  |
| line_total | decimal(14,0) | YES |  | STORED GENERATED |  |

## Bảng order_status_history (0 dòng)

| Thuộc tính | Kiểu dữ liệu | Cho phép NULL | Khóa | Bổ sung | Mô tả |
|---|---|---|---|---|---|
| id | bigint unsigned | NO | PRI | auto_increment |  |
| order_id | bigint unsigned | NO | MUL |  |  |
| changed_by | bigint unsigned | YES | MUL |  |  |
| from_status | enum('pending','preparing','handed_over','shipping','completed','cancelled') | YES |  |  |  |
| to_status | enum('pending','preparing','handed_over','shipping','completed','cancelled') | NO |  |  |  |
| note | varchar(500) | NO |  |  |  |
| proof_image_url | varchar(2048) | YES |  |  |  |
| created_at | datetime(3) | NO |  | DEFAULT_GENERATED |  |

## Bảng orders (0 dòng)

| Thuộc tính | Kiểu dữ liệu | Cho phép NULL | Khóa | Bổ sung | Mô tả |
|---|---|---|---|---|---|
| id | bigint unsigned | NO | PRI | auto_increment |  |
| order_code | varchar(50) | NO | UNI |  |  |
| user_id | bigint unsigned | NO | MUL |  |  |
| coupon_id | bigint unsigned | YES | MUL |  |  |
| coupon_code | varchar(40) | YES |  |  | Snapshot; retained when coupon changes |
| recipient_name | varchar(120) | NO |  |  |  |
| recipient_phone | varchar(20) | NO |  |  |  |
| recipient_email | varchar(254) | NO |  |  |  |
| shipping_address | varchar(500) | NO |  |  |  |
| customer_note | text | YES |  |  |  |
| tracking_code | varchar(40) | YES |  |  |  |
| shipper_id | bigint unsigned | YES | MUL |  |  |
| status | enum('pending','preparing','handed_over','shipping','completed','cancelled') | NO | MUL |  |  |
| subtotal | decimal(14,0) | NO |  |  |  |
| discount_amount | decimal(14,0) | NO |  |  |  |
| shipping_fee | decimal(14,0) | NO |  |  |  |
| total_amount | decimal(14,0) | YES |  | STORED GENERATED |  |
| confirmed_at | datetime(3) | YES |  |  |  |
| handed_over_at | datetime(3) | YES |  |  |  |
| shipping_started_at | datetime(3) | YES |  |  |  |
| shipper_delivered_at | datetime(3) | YES |  |  |  |
| auto_complete_at | datetime(3) | YES |  |  |  |
| payment_expires_at | datetime(3) | YES |  |  | 10-minute payment window for unpaid QR orders |
| delivery_proof_image | varchar(2048) | YES |  |  |  |
| delivery_note | varchar(500) | NO |  |  |  |
| cancelled_at | datetime(3) | YES |  |  |  |
| completed_at | datetime(3) | YES |  |  |  |
| created_at | datetime(3) | NO | MUL | DEFAULT_GENERATED |  |
| updated_at | datetime(3) | NO |  | DEFAULT_GENERATED on update CURRENT_TIMESTAMP(3) |  |

## Bảng password_reset_tokens (0 dòng)

| Thuộc tính | Kiểu dữ liệu | Cho phép NULL | Khóa | Bổ sung | Mô tả |
|---|---|---|---|---|---|
| id | bigint unsigned | NO | PRI | auto_increment |  |
| user_id | bigint unsigned | NO | MUL |  |  |
| token_hash | binary(32) | NO | UNI |  |  |
| attempts | tinyint unsigned | NO |  |  |  |
| expires_at | datetime(3) | NO |  |  |  |
| used_at | datetime(3) | YES |  |  |  |
| created_at | datetime(3) | NO |  | DEFAULT_GENERATED |  |

## Bảng payments (0 dòng)

| Thuộc tính | Kiểu dữ liệu | Cho phép NULL | Khóa | Bổ sung | Mô tả |
|---|---|---|---|---|---|
| id | bigint unsigned | NO | PRI | auto_increment |  |
| order_id | bigint unsigned | NO | UNI |  |  |
| method | enum('COD','QR') | NO |  |  |  |
| status | enum('unpaid','paid','failed','refunded') | NO |  |  |  |
| amount | decimal(14,0) | NO |  |  |  |
| transaction_reference | varchar(120) | YES | UNI |  |  |
| paid_at | datetime(3) | YES |  |  |  |
| refunded_at | datetime(3) | YES |  |  |  |
| created_at | datetime(3) | NO |  | DEFAULT_GENERATED |  |
| updated_at | datetime(3) | NO |  | DEFAULT_GENERATED on update CURRENT_TIMESTAMP(3) |  |

## Bảng permissions (13 dòng)

| Thuộc tính | Kiểu dữ liệu | Cho phép NULL | Khóa | Bổ sung | Mô tả |
|---|---|---|---|---|---|
| code | varchar(64) | NO | PRI |  |  |
| name | varchar(120) | NO |  |  |  |

## Bảng product_colors (51 dòng)

| Thuộc tính | Kiểu dữ liệu | Cho phép NULL | Khóa | Bổ sung | Mô tả |
|---|---|---|---|---|---|
| id | bigint unsigned | NO | PRI | auto_increment |  |
| product_id | bigint unsigned | NO | MUL |  |  |
| name | varchar(80) | NO |  |  | Empty = no color |
| image_url | varchar(2048) | YES |  |  | NULL falls back to products.main_image_url |
| sort_order | smallint unsigned | NO |  |  |  |

## Bảng product_options (99 dòng)

| Thuộc tính | Kiểu dữ liệu | Cho phép NULL | Khóa | Bổ sung | Mô tả |
|---|---|---|---|---|---|
| id | bigint unsigned | NO | PRI | auto_increment |  |
| product_id | bigint unsigned | NO | MUL |  |  |
| value | varchar(80) | NO |  |  | 39, XL, 10kg; empty = no option |
| sort_order | smallint unsigned | NO |  |  |  |

## Bảng product_reviews (0 dòng)

| Thuộc tính | Kiểu dữ liệu | Cho phép NULL | Khóa | Bổ sung | Mô tả |
|---|---|---|---|---|---|
| id | bigint unsigned | NO | PRI | auto_increment |  |
| product_id | bigint unsigned | NO | MUL |  |  |
| user_id | bigint unsigned | NO | MUL |  |  |
| rating | tinyint unsigned | NO |  |  |  |
| comment | varchar(1000) | NO |  |  |  |
| status | enum('visible','hidden') | NO |  |  |  |
| created_at | datetime(3) | NO |  | DEFAULT_GENERATED |  |
| updated_at | datetime(3) | NO |  | DEFAULT_GENERATED on update CURRENT_TIMESTAMP(3) |  |

## Bảng product_variants (159 dòng)

| Thuộc tính | Kiểu dữ liệu | Cho phép NULL | Khóa | Bổ sung | Mô tả |
|---|---|---|---|---|---|
| id | bigint unsigned | NO | PRI | auto_increment |  |
| product_id | bigint unsigned | NO | MUL |  |  |
| option_id | bigint unsigned | NO |  |  |  |
| color_id | bigint unsigned | NO |  |  |  |
| sku | varchar(80) | NO | UNI |  |  |
| stock | int unsigned | NO |  |  |  |
| is_active | tinyint(1) | NO |  |  |  |
| updated_at | datetime(3) | NO |  | DEFAULT_GENERATED on update CURRENT_TIMESTAMP(3) |  |

## Bảng products (32 dòng)

| Thuộc tính | Kiểu dữ liệu | Cho phép NULL | Khóa | Bổ sung | Mô tả |
|---|---|---|---|---|---|
| id | bigint unsigned | NO | PRI | auto_increment |  |
| public_code | varchar(40) | NO | UNI |  | Existing frontend ID, e.g. p01 |
| category_id | smallint unsigned | NO | MUL |  |  |
| brand_id | smallint unsigned | NO | MUL |  |  |
| name | varchar(255) | NO |  |  |  |
| description | text | NO |  |  |  |
| price | decimal(14,0) | NO |  |  | VND |
| old_price | decimal(14,0) | YES |  |  | NULL means no crossed-out price |
| option_label | varchar(80) | NO |  |  |  |
| main_image_url | varchar(2048) | YES |  |  |  |
| rating | decimal(2,1) | NO |  |  | Display aggregate, not an individual review |
| sold_count | int unsigned | NO |  |  | Display counter; update in the order transaction |
| featured | tinyint(1) | NO |  |  |  |
| status | enum('active','hidden','deleted') | NO | MUL |  |  |
| created_at | datetime(3) | NO |  | DEFAULT_GENERATED |  |
| updated_at | datetime(3) | NO |  | DEFAULT_GENERATED on update CURRENT_TIMESTAMP(3) |  |

## Bảng role_permissions (21 dòng)

| Thuộc tính | Kiểu dữ liệu | Cho phép NULL | Khóa | Bổ sung | Mô tả |
|---|---|---|---|---|---|
| role_code | varchar(16) | NO | PRI |  |  |
| permission_code | varchar(64) | NO | PRI |  |  |

## Bảng roles (5 dòng)

| Thuộc tính | Kiểu dữ liệu | Cho phép NULL | Khóa | Bổ sung | Mô tả |
|---|---|---|---|---|---|
| code | varchar(16) | NO | PRI |  |  |
| name | varchar(80) | NO |  |  |  |

## Bảng user_addresses (0 dòng)

| Thuộc tính | Kiểu dữ liệu | Cho phép NULL | Khóa | Bổ sung | Mô tả |
|---|---|---|---|---|---|
| id | bigint unsigned | NO | PRI | auto_increment |  |
| public_code | varchar(40) | NO | UNI |  |  |
| user_id | bigint unsigned | NO | MUL |  |  |
| recipient_name | varchar(120) | NO |  |  |  |
| recipient_phone | varchar(20) | NO |  |  |  |
| province_code | varchar(10) | NO |  |  |  |
| province_name | varchar(120) | NO |  |  |  |
| ward_code | varchar(20) | NO |  |  |  |
| ward_name | varchar(120) | NO |  |  |  |
| street_address | varchar(300) | NO |  |  |  |
| full_address | varchar(500) | NO |  |  |  |
| address_type | enum('home','office') | NO |  |  |  |
| is_default | tinyint(1) | NO |  |  |  |
| created_at | datetime(3) | NO |  | DEFAULT_GENERATED |  |
| updated_at | datetime(3) | NO |  | DEFAULT_GENERATED on update CURRENT_TIMESTAMP(3) |  |

## Bảng user_sessions (0 dòng)

| Thuộc tính | Kiểu dữ liệu | Cho phép NULL | Khóa | Bổ sung | Mô tả |
|---|---|---|---|---|---|
| id | bigint unsigned | NO | PRI | auto_increment |  |
| user_id | bigint unsigned | NO | MUL |  |  |
| token_hash | binary(32) | NO | UNI |  | SHA-256 of a random session token; never the raw token |
| expires_at | datetime(3) | NO | MUL |  |  |
| revoked_at | datetime(3) | YES |  |  |  |
| created_at | datetime(3) | NO |  | DEFAULT_GENERATED |  |

## Bảng users (4 dòng)

| Thuộc tính | Kiểu dữ liệu | Cho phép NULL | Khóa | Bổ sung | Mô tả |
|---|---|---|---|---|---|
| id | bigint unsigned | NO | PRI | auto_increment |  |
| public_code | varchar(40) | NO | UNI |  | Existing frontend ID, e.g. u_demo |
| role_code | varchar(16) | NO | MUL |  |  |
| full_name | varchar(120) | NO |  |  |  |
| email | varchar(254) | NO | UNI |  |  |
| username | varchar(80) | YES | UNI |  |  |
| phone | varchar(20) | NO |  |  |  |
| default_address | varchar(500) | NO |  |  |  |
| password_hash | varchar(255) | NO |  |  |  |
| status | enum('active','locked','deleted') | NO |  |  |  |
| tier_override | tinyint unsigned | YES |  |  | NULL = automatic customer tier |
| created_at | datetime(3) | NO |  | DEFAULT_GENERATED |  |
| updated_at | datetime(3) | NO |  | DEFAULT_GENERATED on update CURRENT_TIMESTAMP(3) |  |

## Quan hệ khóa ngoại

| Bảng con | Cột | Bảng cha | Cột tham chiếu |
|---|---|---|---|
| audit_logs | actor_id | users | id |
| cart_items | cart_id | carts | id |
| cart_items | variant_id | product_variants | id |
| carts | coupon_id | coupons | id |
| carts | user_id | users | id |
| categories | parent_id | categories | id |
| inventory_movements | order_id | orders | id |
| inventory_movements | changed_by | users | id |
| inventory_movements | variant_id | product_variants | id |
| order_items | order_id | orders | id |
| order_items | variant_id | product_variants | id |
| order_status_history | order_id | orders | id |
| order_status_history | changed_by | users | id |
| orders | coupon_id | coupons | id |
| orders | shipper_id | users | id |
| orders | user_id | users | id |
| password_reset_tokens | user_id | users | id |
| payments | order_id | orders | id |
| product_colors | product_id | products | id |
| product_options | product_id | products | id |
| product_reviews | product_id | products | id |
| product_reviews | user_id | users | id |
| product_variants | product_id | product_colors | product_id |
| product_variants | color_id | product_colors | id |
| product_variants | product_id | product_options | product_id |
| product_variants | option_id | product_options | id |
| product_variants | product_id | products | id |
| products | brand_id | brands | id |
| products | category_id | categories | id |
| role_permissions | permission_code | permissions | code |
| role_permissions | role_code | roles | code |
| user_addresses | user_id | users | id |
| user_sessions | user_id | users | id |
| users | role_code | roles | code |
