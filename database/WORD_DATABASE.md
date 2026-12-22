# C?u tr?c database APEX SPORT ?? t?o tr?n MySQL

Database: **apex_sport**. B?n xu?t c?u tr?c c?p nh?t ng?y 06/11/2026, g?m **21 b?ng** sau khi th?m nh?t k? thay ??i.

Ch? xu?t c?u tr?c v? s? l??ng d?ng; kh?ng xu?t gi? tr? m?t kh?u, hash, token ho?c d? li?u c? nh?n.

H??ng d?n nh?t k?: [LICH_SU_THAY_DOI.md](LICH_SU_THAY_DOI.md).

Ph?n quy?n b?n nh?m s? d?ng v? vai tr? nh?n vi?n: [PHAN_QUYEN.md](PHAN_QUYEN.md).

## B?ng audit_logs (0 d?ng)

| Thu?c t?nh | Ki?u d? li?u | Cho ph?p NULL | Kh?a | B? sung | M? t? |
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

## B?ng brands (11 d?ng)

| Thu?c t?nh | Ki?u d? li?u | Cho ph?p NULL | Kh?a | B? sung | M? t? |
|---|---|---|---|---|---|
| id | smallint unsigned | NO | PRI | auto_increment |  |
| name | varchar(100) | NO | UNI |  |  |
| is_active | tinyint(1) | NO |  |  |  |

## B?ng cart_items (0 d?ng)

| Thu?c t?nh | Ki?u d? li?u | Cho ph?p NULL | Kh?a | B? sung | M? t? |
|---|---|---|---|---|---|
| id | bigint unsigned | NO | PRI | auto_increment |  |
| cart_id | bigint unsigned | NO | MUL |  |  |
| variant_id | bigint unsigned | NO | MUL |  |  |
| quantity | int unsigned | NO |  |  |  |
| created_at | datetime(3) | NO |  | DEFAULT_GENERATED |  |
| updated_at | datetime(3) | NO |  | DEFAULT_GENERATED on update CURRENT_TIMESTAMP(3) |  |

## B?ng carts (8 d?ng)

| Thu?c t?nh | Ki?u d? li?u | Cho ph?p NULL | Kh?a | B? sung | M? t? |
|---|---|---|---|---|---|
| id | bigint unsigned | NO | PRI | auto_increment |  |
| user_id | bigint unsigned | YES | UNI |  |  |
| guest_token_hash | binary(32) | YES | UNI |  |  |
| coupon_id | bigint unsigned | YES | MUL |  |  |
| expires_at | datetime(3) | YES | MUL |  | Required for guest carts |
| created_at | datetime(3) | NO |  | DEFAULT_GENERATED |  |
| updated_at | datetime(3) | NO |  | DEFAULT_GENERATED on update CURRENT_TIMESTAMP(3) |  |

## B?ng categories (12 d?ng)

| Thu?c t?nh | Ki?u d? li?u | Cho ph?p NULL | Kh?a | B? sung | M? t? |
|---|---|---|---|---|---|
| id | smallint unsigned | NO | PRI | auto_increment |  |
| parent_id | smallint unsigned | YES | MUL |  |  |
| code | varchar(50) | NO | UNI |  | giay, dungcu, dungcu.ta, phukien.khac... |
| name | varchar(120) | NO |  |  |  |
| description | varchar(500) | NO |  |  |  |
| icon | varchar(60) | NO |  |  |  |
| sort_order | smallint unsigned | NO |  |  |  |
| is_active | tinyint(1) | NO |  |  |  |

## B?ng coupons (3 d?ng)

| Thu?c t?nh | Ki?u d? li?u | Cho ph?p NULL | Kh?a | B? sung | M? t? |
|---|---|---|---|---|---|
| id | bigint unsigned | NO | PRI | auto_increment |  |
| code | varchar(40) | NO | UNI |  |  |
| label | varchar(255) | NO |  |  |  |
| discount_type | enum('percent','fixed','ship') | NO |  |  |  |
| value | decimal(14,0) | NO |  |  |  |
| min_order_amount | decimal(14,0) | NO |  |  |  |
| starts_at | datetime(3) | YES |  |  |  |
| expires_at | datetime(3) | YES |  |  |  |
| is_active | tinyint(1) | NO |  |  |  |

## B?ng inventory_movements (157 d?ng)

| Thu?c t?nh | Ki?u d? li?u | Cho ph?p NULL | Kh?a | B? sung | M? t? |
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

## B?ng order_items (0 d?ng)

| Thu?c t?nh | Ki?u d? li?u | Cho ph?p NULL | Kh?a | B? sung | M? t? |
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

## B?ng order_status_history (0 d?ng)

| Thu?c t?nh | Ki?u d? li?u | Cho ph?p NULL | Kh?a | B? sung | M? t? |
|---|---|---|---|---|---|
| id | bigint unsigned | NO | PRI | auto_increment |  |
| order_id | bigint unsigned | NO | MUL |  |  |
| changed_by | bigint unsigned | YES | MUL |  |  |
| from_status | enum('pending','shipping','completed','cancelled') | YES |  |  |  |
| to_status | enum('pending','shipping','completed','cancelled') | NO |  |  |  |
| note | varchar(500) | NO |  |  |  |
| created_at | datetime(3) | NO |  | DEFAULT_GENERATED |  |

## B?ng orders (0 d?ng)

| Thu?c t?nh | Ki?u d? li?u | Cho ph?p NULL | Kh?a | B? sung | M? t? |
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
| status | enum('pending','shipping','completed','cancelled') | NO | MUL |  |  |
| subtotal | decimal(14,0) | NO |  |  |  |
| discount_amount | decimal(14,0) | NO |  |  |  |
| shipping_fee | decimal(14,0) | NO |  |  |  |
| total_amount | decimal(14,0) | YES |  | STORED GENERATED |  |
| cancelled_at | datetime(3) | YES |  |  |  |
| completed_at | datetime(3) | YES |  |  |  |
| created_at | datetime(3) | NO | MUL | DEFAULT_GENERATED |  |
| updated_at | datetime(3) | NO |  | DEFAULT_GENERATED on update CURRENT_TIMESTAMP(3) |  |

## B?ng password_reset_tokens (0 d?ng)

| Thu?c t?nh | Ki?u d? li?u | Cho ph?p NULL | Kh?a | B? sung | M? t? |
|---|---|---|---|---|---|
| id | bigint unsigned | NO | PRI | auto_increment |  |
| user_id | bigint unsigned | NO | MUL |  |  |
| token_hash | binary(32) | NO | UNI |  |  |
| attempts | tinyint unsigned | NO |  |  |  |
| expires_at | datetime(3) | NO |  |  |  |
| used_at | datetime(3) | YES |  |  |  |
| created_at | datetime(3) | NO |  | DEFAULT_GENERATED |  |

## B?ng payments (0 d?ng)

| Thu?c t?nh | Ki?u d? li?u | Cho ph?p NULL | Kh?a | B? sung | M? t? |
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

## B?ng permissions (9 d?ng)

| Thu?c t?nh | Ki?u d? li?u | Cho ph?p NULL | Kh?a | B? sung | M? t? |
|---|---|---|---|---|---|
| code | varchar(64) | NO | PRI |  |  |
| name | varchar(120) | NO |  |  |  |

## B?ng product_colors (51 d?ng)

| Thu?c t?nh | Ki?u d? li?u | Cho ph?p NULL | Kh?a | B? sung | M? t? |
|---|---|---|---|---|---|
| id | bigint unsigned | NO | PRI | auto_increment |  |
| product_id | bigint unsigned | NO | MUL |  |  |
| name | varchar(80) | NO |  |  | Empty = no color |
| image_url | varchar(2048) | YES |  |  | NULL falls back to products.main_image_url |
| sort_order | smallint unsigned | NO |  |  |  |

## B?ng product_options (99 d?ng)

| Thu?c t?nh | Ki?u d? li?u | Cho ph?p NULL | Kh?a | B? sung | M? t? |
|---|---|---|---|---|---|
| id | bigint unsigned | NO | PRI | auto_increment |  |
| product_id | bigint unsigned | NO | MUL |  |  |
| value | varchar(80) | NO |  |  | 39, XL, 10kg; empty = no option |
| sort_order | smallint unsigned | NO |  |  |  |

## B?ng product_variants (159 d?ng)

| Thu?c t?nh | Ki?u d? li?u | Cho ph?p NULL | Kh?a | B? sung | M? t? |
|---|---|---|---|---|---|
| id | bigint unsigned | NO | PRI | auto_increment |  |
| product_id | bigint unsigned | NO | MUL |  |  |
| option_id | bigint unsigned | NO |  |  |  |
| color_id | bigint unsigned | NO |  |  |  |
| sku | varchar(80) | NO | UNI |  |  |
| stock | int unsigned | NO |  |  |  |
| is_active | tinyint(1) | NO |  |  |  |
| updated_at | datetime(3) | NO |  | DEFAULT_GENERATED on update CURRENT_TIMESTAMP(3) |  |

## B?ng products (32 d?ng)

| Thu?c t?nh | Ki?u d? li?u | Cho ph?p NULL | Kh?a | B? sung | M? t? |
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

## B?ng role_permissions (11 d?ng)

| Thu?c t?nh | Ki?u d? li?u | Cho ph?p NULL | Kh?a | B? sung | M? t? |
|---|---|---|---|---|---|
| role_code | varchar(16) | NO | PRI |  |  |
| permission_code | varchar(64) | NO | PRI |  |  |

## B?ng roles (3 d?ng)

| Thu?c t?nh | Ki?u d? li?u | Cho ph?p NULL | Kh?a | B? sung | M? t? |
|---|---|---|---|---|---|
| code | varchar(16) | NO | PRI |  |  |
| name | varchar(80) | NO |  |  |  |

## B?ng user_sessions (3 d?ng)

| Thu?c t?nh | Ki?u d? li?u | Cho ph?p NULL | Kh?a | B? sung | M? t? |
|---|---|---|---|---|---|
| id | bigint unsigned | NO | PRI | auto_increment |  |
| user_id | bigint unsigned | NO | MUL |  |  |
| token_hash | binary(32) | NO | UNI |  | SHA-256 of a random session token; never the raw token |
| expires_at | datetime(3) | NO | MUL |  |  |
| revoked_at | datetime(3) | YES |  |  |  |
| created_at | datetime(3) | NO |  | DEFAULT_GENERATED |  |

## B?ng users (2 d?ng)

| Thu?c t?nh | Ki?u d? li?u | Cho ph?p NULL | Kh?a | B? sung | M? t? |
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
| created_at | datetime(3) | NO |  | DEFAULT_GENERATED |  |
| updated_at | datetime(3) | NO |  | DEFAULT_GENERATED on update CURRENT_TIMESTAMP(3) |  |

## Quan h? kh?a ngo?i

| B?ng con | C?t | B?ng cha | C?t tham chi?u |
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
| orders | user_id | users | id |
| password_reset_tokens | user_id | users | id |
| payments | order_id | orders | id |
| product_colors | product_id | products | id |
| product_options | product_id | products | id |
| product_variants | product_id | product_colors | product_id |
| product_variants | color_id | product_colors | id |
| product_variants | product_id | product_options | product_id |
| product_variants | option_id | product_options | id |
| product_variants | product_id | products | id |
| products | brand_id | brands | id |
| products | category_id | categories | id |
| role_permissions | permission_code | permissions | code |
| role_permissions | role_code | roles | code |
| user_sessions | user_id | users | id |
| users | role_code | roles | code |
