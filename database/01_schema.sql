-- APEX SPORT - MySQL 8.4 / InnoDB. Run once on a new database.
-- This script never drops an existing database or table.
SET NAMES utf8mb4 COLLATE utf8mb4_0900_ai_ci;
SET SESSION time_zone = '+00:00';
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION';
CREATE DATABASE IF NOT EXISTS apex_sport
  CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE apex_sport;

CREATE TABLE roles (
  code VARCHAR(16) PRIMARY KEY,
  name VARCHAR(80) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE permissions (
  code VARCHAR(64) PRIMARY KEY,
  name VARCHAR(120) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE role_permissions (
  role_code VARCHAR(16) NOT NULL,
  permission_code VARCHAR(64) NOT NULL,
  PRIMARY KEY (role_code, permission_code),
  CONSTRAINT fk_rp_role FOREIGN KEY (role_code) REFERENCES roles(code),
  CONSTRAINT fk_rp_permission FOREIGN KEY (permission_code) REFERENCES permissions(code)
) ENGINE=InnoDB;

CREATE TABLE users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  public_code VARCHAR(40) NOT NULL UNIQUE COMMENT 'Existing frontend ID, e.g. u_demo',
  role_code VARCHAR(16) NOT NULL DEFAULT 'user',
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,
  username VARCHAR(80) NULL UNIQUE,
  phone VARCHAR(20) NOT NULL DEFAULT '',
  default_address VARCHAR(500) NOT NULL DEFAULT '',
  password_hash VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  status ENUM('active', 'locked', 'deleted') NOT NULL DEFAULT 'active',
  tier_override TINYINT UNSIGNED NULL COMMENT 'NULL = automatic customer tier',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY idx_users_role_status (role_code, status),
  CONSTRAINT fk_users_role FOREIGN KEY (role_code) REFERENCES roles(code),
  CONSTRAINT chk_users_registered_role CHECK (role_code <> 'guest'),
  CONSTRAINT chk_users_name CHECK (CHAR_LENGTH(TRIM(full_name)) > 0),
  CONSTRAINT chk_users_email CHECK (CHAR_LENGTH(TRIM(email)) > 0),
  CONSTRAINT chk_users_username CHECK (username IS NULL OR CHAR_LENGTH(TRIM(username)) > 0)
) ENGINE=InnoDB;

CREATE TABLE user_sessions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  token_hash BINARY(32) NOT NULL UNIQUE COMMENT 'SHA-256 of a random session token; never the raw token',
  expires_at DATETIME(3) NOT NULL,
  revoked_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_sessions_user_expiry (user_id, expires_at),
  KEY idx_sessions_expiry (expires_at),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_sessions_expiry CHECK (expires_at > created_at)
) ENGINE=InnoDB;

CREATE TABLE password_reset_tokens (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  token_hash BINARY(32) NOT NULL UNIQUE,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  expires_at DATETIME(3) NOT NULL,
  used_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_reset_user_expiry (user_id, expires_at),
  CONSTRAINT fk_reset_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_reset_attempts CHECK (attempts <= 5),
  CONSTRAINT chk_reset_expiry CHECK (expires_at > created_at)
) ENGINE=InnoDB;

CREATE TABLE categories (
  id SMALLINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  parent_id SMALLINT UNSIGNED NULL,
  code VARCHAR(50) NOT NULL UNIQUE COMMENT 'giay, dungcu, dungcu.ta, phukien.khac...',
  name VARCHAR(120) NOT NULL,
  description VARCHAR(500) NOT NULL DEFAULT '',
  icon VARCHAR(60) NOT NULL DEFAULT '',
  sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  CONSTRAINT fk_categories_parent FOREIGN KEY (parent_id) REFERENCES categories(id)
) ENGINE=InnoDB;

CREATE TABLE brands (
  id SMALLINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
) ENGINE=InnoDB;

CREATE TABLE products (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  public_code VARCHAR(40) NOT NULL UNIQUE COMMENT 'Existing frontend ID, e.g. p01',
  category_id SMALLINT UNSIGNED NOT NULL,
  brand_id SMALLINT UNSIGNED NOT NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT NOT NULL,
  price DECIMAL(14,0) NOT NULL COMMENT 'VND',
  old_price DECIMAL(14,0) NULL COMMENT 'NULL means no crossed-out price',
  option_label VARCHAR(80) NOT NULL DEFAULT '',
  main_image_url VARCHAR(2048) NULL,
  rating DECIMAL(2,1) NOT NULL DEFAULT 0 COMMENT 'Display aggregate, not an individual review',
  sold_count INT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'Display counter; update in the order transaction',
  featured BOOLEAN NOT NULL DEFAULT FALSE,
  status ENUM('active', 'hidden', 'deleted') NOT NULL DEFAULT 'active',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY idx_products_category_status (category_id, status),
  KEY idx_products_brand_status (brand_id, status),
  KEY idx_products_featured (status, featured),
  KEY idx_products_price (status, price),
  KEY idx_products_sold (status, sold_count),
  CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES categories(id),
  CONSTRAINT fk_products_brand FOREIGN KEY (brand_id) REFERENCES brands(id),
  CONSTRAINT chk_products_price CHECK (price > 0),
  CONSTRAINT chk_products_old_price CHECK (old_price IS NULL OR old_price >= price),
  CONSTRAINT chk_products_rating CHECK (rating BETWEEN 0 AND 5)
) ENGINE=InnoDB;

CREATE TABLE product_options (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id BIGINT UNSIGNED NOT NULL,
  value VARCHAR(80) NOT NULL DEFAULT '' COMMENT '39, XL, 10kg; empty = no option',
  sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  UNIQUE KEY uq_options_value (product_id, value),
  UNIQUE KEY uq_options_product_id (product_id, id),
  CONSTRAINT fk_options_product FOREIGN KEY (product_id) REFERENCES products(id)
) ENGINE=InnoDB;

CREATE TABLE product_colors (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(80) NOT NULL DEFAULT '' COMMENT 'Empty = no color',
  image_url VARCHAR(2048) NULL COMMENT 'NULL falls back to products.main_image_url',
  sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  UNIQUE KEY uq_colors_name (product_id, name),
  UNIQUE KEY uq_colors_product_id (product_id, id),
  CONSTRAINT fk_colors_product FOREIGN KEY (product_id) REFERENCES products(id)
) ENGINE=InnoDB;

CREATE TABLE product_variants (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id BIGINT UNSIGNED NOT NULL,
  option_id BIGINT UNSIGNED NOT NULL,
  color_id BIGINT UNSIGNED NOT NULL,
  sku VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  stock INT UNSIGNED NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_variants_combination (product_id, option_id, color_id),
  KEY idx_variants_option (product_id, option_id),
  KEY idx_variants_color (product_id, color_id),
  CONSTRAINT fk_variants_product FOREIGN KEY (product_id) REFERENCES products(id),
  CONSTRAINT fk_variants_option FOREIGN KEY (product_id, option_id) REFERENCES product_options(product_id, id),
  CONSTRAINT fk_variants_color FOREIGN KEY (product_id, color_id) REFERENCES product_colors(product_id, id)
) ENGINE=InnoDB;

CREATE TABLE coupons (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(40) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL UNIQUE,
  label VARCHAR(255) NOT NULL,
  discount_type ENUM('percent', 'fixed', 'ship') NOT NULL,
  value DECIMAL(14,0) NOT NULL DEFAULT 0,
  min_order_amount DECIMAL(14,0) NOT NULL DEFAULT 0,
  is_public BOOLEAN NOT NULL DEFAULT TRUE COMMENT 'TRUE = shown publicly; FALSE = secret code',
  usage_limit INT UNSIGNED NULL COMMENT 'NULL = unlimited accounts; >0 = max total redemptions',
  starts_at DATETIME(3) NULL,
  expires_at DATETIME(3) NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  CONSTRAINT chk_coupons_value CHECK (
    (discount_type = 'percent' AND value > 0 AND value <= 100) OR
    (discount_type = 'fixed' AND value > 0) OR
    (discount_type = 'ship' AND value = 0)
  ),
  CONSTRAINT chk_coupons_minimum CHECK (min_order_amount >= 0),
  CONSTRAINT chk_coupons_usage_limit CHECK (usage_limit IS NULL OR usage_limit > 0),
  CONSTRAINT chk_coupons_dates CHECK (starts_at IS NULL OR expires_at IS NULL OR expires_at > starts_at)
) ENGINE=InnoDB;

CREATE TABLE carts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NULL UNIQUE,
  guest_token_hash BINARY(32) NULL UNIQUE,
  coupon_id BIGINT UNSIGNED NULL,
  expires_at DATETIME(3) NULL COMMENT 'Required for guest carts',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY idx_carts_expiry (expires_at),
  CONSTRAINT fk_carts_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_carts_coupon FOREIGN KEY (coupon_id) REFERENCES coupons(id) ON DELETE SET NULL,
  CONSTRAINT chk_carts_owner CHECK (
    (user_id IS NOT NULL AND guest_token_hash IS NULL) OR
    (user_id IS NULL AND guest_token_hash IS NOT NULL)
  ),
  CONSTRAINT chk_carts_guest_expiry CHECK (guest_token_hash IS NULL OR expires_at IS NOT NULL),
  CONSTRAINT chk_carts_expiry CHECK (expires_at IS NULL OR expires_at > created_at)
) ENGINE=InnoDB;

CREATE TABLE cart_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  cart_id BIGINT UNSIGNED NOT NULL,
  variant_id BIGINT UNSIGNED NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_cart_items_variant (cart_id, variant_id),
  CONSTRAINT fk_cart_items_cart FOREIGN KEY (cart_id) REFERENCES carts(id) ON DELETE CASCADE,
  CONSTRAINT fk_cart_items_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id),
  CONSTRAINT chk_cart_items_quantity CHECK (quantity > 0)
) ENGINE=InnoDB;

CREATE TABLE orders (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_code VARCHAR(50) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  user_id BIGINT UNSIGNED NOT NULL,
  coupon_id BIGINT UNSIGNED NULL,
  coupon_code VARCHAR(40) NULL COMMENT 'Snapshot; retained when coupon changes',
  recipient_name VARCHAR(120) NOT NULL,
  recipient_phone VARCHAR(20) NOT NULL,
  recipient_email VARCHAR(254) NOT NULL DEFAULT '',
  shipping_address VARCHAR(500) NOT NULL,
  customer_note TEXT NULL,
  tracking_code VARCHAR(40) NULL,
  shipper_id BIGINT UNSIGNED NULL,
  status ENUM('pending', 'preparing', 'handed_over', 'shipping', 'completed', 'cancelled') NOT NULL DEFAULT 'pending',
  subtotal DECIMAL(14,0) NOT NULL,
  discount_amount DECIMAL(14,0) NOT NULL DEFAULT 0,
  shipping_fee DECIMAL(14,0) NOT NULL DEFAULT 0,
  total_amount DECIMAL(14,0) GENERATED ALWAYS AS (subtotal - discount_amount + shipping_fee) STORED,
  confirmed_at DATETIME(3) NULL,
  handed_over_at DATETIME(3) NULL,
  shipping_started_at DATETIME(3) NULL,
  shipper_delivered_at DATETIME(3) NULL,
  auto_complete_at DATETIME(3) NULL,
  payment_expires_at DATETIME(3) NULL COMMENT '10-minute payment window for unpaid QR orders',
  delivery_proof_image VARCHAR(2048) NULL,
  delivery_note VARCHAR(500) NOT NULL DEFAULT '',
  cancelled_at DATETIME(3) NULL,
  completed_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY idx_orders_user_created (user_id, created_at),
  KEY idx_orders_status_created (status, created_at),
  KEY idx_orders_shipper_status (shipper_id, status),
  KEY idx_orders_auto_complete (status, auto_complete_at),
  KEY idx_orders_payment_expires (status, payment_expires_at),
  KEY idx_orders_created (created_at),
  CONSTRAINT fk_orders_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_orders_shipper FOREIGN KEY (shipper_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_orders_coupon FOREIGN KEY (coupon_id) REFERENCES coupons(id) ON DELETE SET NULL,
  CONSTRAINT chk_orders_amounts CHECK (subtotal >= 0 AND discount_amount >= 0 AND discount_amount <= subtotal AND shipping_fee >= 0),
  CONSTRAINT chk_orders_recipient CHECK (CHAR_LENGTH(TRIM(recipient_name)) > 0 AND CHAR_LENGTH(TRIM(recipient_phone)) > 0 AND CHAR_LENGTH(TRIM(shipping_address)) > 0),
  CONSTRAINT chk_orders_cancelled CHECK ((status = 'cancelled' AND cancelled_at IS NOT NULL) OR (status <> 'cancelled' AND cancelled_at IS NULL)),
  CONSTRAINT chk_orders_completed CHECK ((status = 'completed' AND completed_at IS NOT NULL) OR (status <> 'completed' AND completed_at IS NULL))
) ENGINE=InnoDB;

CREATE TABLE order_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id BIGINT UNSIGNED NOT NULL,
  variant_id BIGINT UNSIGNED NOT NULL,
  product_code VARCHAR(40) NOT NULL,
  product_name VARCHAR(255) NOT NULL,
  sku VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  option_value VARCHAR(80) NOT NULL DEFAULT '',
  color_name VARCHAR(80) NOT NULL DEFAULT '',
  image_url VARCHAR(2048) NULL,
  unit_price DECIMAL(14,0) NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  line_total DECIMAL(14,0) GENERATED ALWAYS AS (unit_price * quantity) STORED,
  UNIQUE KEY uq_order_items_variant (order_id, variant_id),
  CONSTRAINT fk_order_items_order FOREIGN KEY (order_id) REFERENCES orders(id),
  CONSTRAINT fk_order_items_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id),
  CONSTRAINT chk_order_items_price CHECK (unit_price > 0),
  CONSTRAINT chk_order_items_quantity CHECK (quantity > 0)
) ENGINE=InnoDB;

CREATE TABLE payments (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id BIGINT UNSIGNED NOT NULL UNIQUE,
  method ENUM('COD', 'QR') NOT NULL,
  status ENUM('unpaid', 'paid', 'failed', 'refunded') NOT NULL DEFAULT 'unpaid',
  amount DECIMAL(14,0) NOT NULL,
  transaction_reference VARCHAR(120) NULL UNIQUE,
  paid_at DATETIME(3) NULL,
  refunded_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_payments_order FOREIGN KEY (order_id) REFERENCES orders(id),
  CONSTRAINT chk_payments_amount CHECK (amount >= 0),
  CONSTRAINT chk_payments_paid CHECK ((status IN ('paid', 'refunded') AND paid_at IS NOT NULL) OR (status IN ('unpaid', 'failed') AND paid_at IS NULL)),
  CONSTRAINT chk_payments_refund CHECK ((status = 'refunded' AND refunded_at IS NOT NULL) OR (status <> 'refunded' AND refunded_at IS NULL))
) ENGINE=InnoDB;

CREATE TABLE order_status_history (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id BIGINT UNSIGNED NOT NULL,
  changed_by BIGINT UNSIGNED NULL,
  from_status ENUM('pending', 'preparing', 'handed_over', 'shipping', 'completed', 'cancelled') NULL,
  to_status ENUM('pending', 'preparing', 'handed_over', 'shipping', 'completed', 'cancelled') NOT NULL,
  note VARCHAR(500) NOT NULL DEFAULT '',
  proof_image_url VARCHAR(2048) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_order_history (order_id, created_at, id),
  CONSTRAINT fk_history_order FOREIGN KEY (order_id) REFERENCES orders(id),
  CONSTRAINT fk_history_user FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_history_transition CHECK (
    (from_status IS NULL AND to_status = 'pending') OR
    (from_status IS NOT NULL AND (
      (from_status = 'pending' AND to_status IN ('pending', 'preparing', 'shipping', 'cancelled')) OR
      (from_status = 'preparing' AND to_status IN ('handed_over', 'cancelled')) OR
      (from_status = 'handed_over' AND to_status = 'shipping') OR
      (from_status = 'shipping' AND to_status IN ('shipping', 'completed'))
    ))
  )
) ENGINE=InnoDB;

CREATE TABLE inventory_movements (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  variant_id BIGINT UNSIGNED NOT NULL,
  order_id BIGINT UNSIGNED NULL,
  changed_by BIGINT UNSIGNED NULL,
  movement_type ENUM('initial', 'adjustment', 'sale', 'cancellation') NOT NULL,
  quantity_delta INT NOT NULL,
  stock_after INT UNSIGNED NOT NULL,
  note VARCHAR(500) NOT NULL DEFAULT '',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_inventory_order_event (order_id, variant_id, movement_type),
  KEY idx_inventory_variant_created (variant_id, created_at, id),
  CONSTRAINT fk_inventory_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id),
  CONSTRAINT fk_inventory_order FOREIGN KEY (order_id) REFERENCES orders(id),
  CONSTRAINT fk_inventory_user FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_inventory_delta CHECK (quantity_delta <> 0),
  CONSTRAINT chk_inventory_direction CHECK (
    (movement_type = 'initial' AND quantity_delta > 0 AND order_id IS NULL) OR
    (movement_type = 'adjustment' AND order_id IS NULL) OR
    (movement_type = 'sale' AND quantity_delta < 0 AND order_id IS NOT NULL) OR
    (movement_type = 'cancellation' AND quantity_delta > 0 AND order_id IS NOT NULL)
  )
) ENGINE=InnoDB;

-- Database guards for the existing rule: admins do not shop.
-- The API must additionally authorize the authenticated actor for every operation.
DELIMITER $$
CREATE TRIGGER trg_carts_customer_insert BEFORE INSERT ON carts FOR EACH ROW
BEGIN
  IF NEW.user_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM users WHERE id = NEW.user_id AND role_code = 'user' AND status = 'active'
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only active customers can own account carts';
  END IF;
END$$

CREATE TRIGGER trg_carts_customer_update BEFORE UPDATE ON carts FOR EACH ROW
BEGIN
  IF NEW.user_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM users WHERE id = NEW.user_id AND role_code = 'user' AND status = 'active'
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only active customers can own account carts';
  END IF;
END$$

CREATE TRIGGER trg_orders_customer_insert BEFORE INSERT ON orders FOR EACH ROW
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM users WHERE id = NEW.user_id AND role_code = 'user' AND status = 'active'
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Only active customers can place orders';
  END IF;
END$$

CREATE TRIGGER trg_orders_customer_update BEFORE UPDATE ON orders FOR EACH ROW
BEGIN
  IF NEW.user_id <> OLD.user_id AND NOT EXISTS (
    SELECT 1 FROM users WHERE id = NEW.user_id AND role_code = 'user' AND status = 'active'
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'An order cannot be reassigned to an admin';
  END IF;
END$$
DELIMITER ;

CREATE VIEW v_product_catalog AS
SELECT p.id, p.public_code, p.name, b.name AS brand,
       COALESCE(parent.code, c.code) AS category_code,
       CASE WHEN c.parent_id IS NULL THEN '' ELSE SUBSTRING_INDEX(c.code, '.', -1) END AS subcategory_code,
       p.price, p.old_price, p.option_label, p.main_image_url,
       p.rating, p.sold_count, p.featured, p.status,
       COALESCE(v.stock, 0) AS stock
FROM products p
JOIN brands b ON b.id = p.brand_id
JOIN categories c ON c.id = p.category_id
LEFT JOIN categories parent ON parent.id = c.parent_id
LEFT JOIN (
  SELECT product_id, SUM(stock) AS stock FROM product_variants
  WHERE is_active = TRUE GROUP BY product_id
) v ON v.product_id = p.id;

CREATE VIEW v_order_summary AS
SELECT o.id, o.order_code, o.user_id, o.recipient_name, o.recipient_phone,
       o.status, o.subtotal, o.discount_amount, o.shipping_fee, o.total_amount,
       p.method AS payment_method, p.status AS payment_status, o.created_at
FROM orders o LEFT JOIN payments p ON p.order_id = o.id;

-- Business audit history (also available as a migration in 04_audit_logs.sql).
CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor_id BIGINT UNSIGNED NULL,
  actor_name VARCHAR(120) NOT NULL,
  action VARCHAR(40) NOT NULL,
  entity_type VARCHAR(40) NOT NULL,
  entity_id VARCHAR(80) NOT NULL,
  entity_label VARCHAR(255) NOT NULL,
  before_data JSON NULL,
  after_data JSON NULL,
  changes JSON NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_audit_entity (entity_type, entity_id, id),
  KEY idx_audit_created (created_at, id),
  KEY idx_audit_actor (actor_id, id),
  CONSTRAINT fk_audit_actor FOREIGN KEY (actor_id) REFERENCES users(id)
) ENGINE=InnoDB;
