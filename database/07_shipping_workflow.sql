-- Shopee-style 5-step order fulfillment workflow + Shipper role + Proof-of-Delivery photo + 24h auto-completion.
-- Safe and idempotent to run multiple times on both new and existing databases.
SET NAMES utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE apex_sport;

INSERT IGNORE INTO roles (code, name) VALUES ('shipper', 'Nhân viên giao hàng');
INSERT IGNORE INTO permissions (code, name) VALUES
  ('shipping.manage', 'Nhận đơn vận chuyển, cập nhật giao hàng và tải ảnh xác nhận');
INSERT IGNORE INTO role_permissions (role_code, permission_code) VALUES
  ('shipper', 'dashboard.access'),
  ('shipper', 'shipping.manage'),
  ('shipper', 'profile.edit');

INSERT INTO users (public_code, role_code, full_name, email, username, phone, password_hash)
SELECT 'u_shipper_demo', 'shipper', 'Trần Quốc Bảo (Shipper SPX)', 'shipper@apexsport.vn', 'shipper', '0900000004',
  '$scrypt$N=16384,r=8,p=1$0ef05ca4cc9a696f2d54ad6d2f907374$64b2e064231b43268d07ef6bb19882ac7f6abab816546d92158c3ae4227608040194d2d877d363fd43c36703368618f8d41c1343375fa982c62b034e96e7bc60'
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM users WHERE public_code = 'u_shipper_demo' OR username = 'shipper' OR email = 'shipper@apexsport.vn'
);

ALTER TABLE orders MODIFY COLUMN status ENUM('pending', 'preparing', 'handed_over', 'shipping', 'completed', 'cancelled') NOT NULL DEFAULT 'pending';

SET @c := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'tracking_code');
SET @s := IF(@c = 0, 'ALTER TABLE orders ADD COLUMN tracking_code VARCHAR(40) NULL AFTER customer_note', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @c := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'shipper_id');
SET @s := IF(@c = 0, 'ALTER TABLE orders ADD COLUMN shipper_id BIGINT UNSIGNED NULL AFTER tracking_code', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @c := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'confirmed_at');
SET @s := IF(@c = 0, 'ALTER TABLE orders ADD COLUMN confirmed_at DATETIME(3) NULL AFTER total_amount', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @c := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'handed_over_at');
SET @s := IF(@c = 0, 'ALTER TABLE orders ADD COLUMN handed_over_at DATETIME(3) NULL AFTER confirmed_at', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @c := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'shipping_started_at');
SET @s := IF(@c = 0, 'ALTER TABLE orders ADD COLUMN shipping_started_at DATETIME(3) NULL AFTER handed_over_at', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @c := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'shipper_delivered_at');
SET @s := IF(@c = 0, 'ALTER TABLE orders ADD COLUMN shipper_delivered_at DATETIME(3) NULL AFTER shipping_started_at', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @c := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'auto_complete_at');
SET @s := IF(@c = 0, 'ALTER TABLE orders ADD COLUMN auto_complete_at DATETIME(3) NULL AFTER shipper_delivered_at', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @c := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'delivery_proof_image');
SET @s := IF(@c = 0, 'ALTER TABLE orders ADD COLUMN delivery_proof_image VARCHAR(2048) NULL AFTER auto_complete_at', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @c := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'delivery_note');
SET @s := IF(@c = 0, 'ALTER TABLE orders ADD COLUMN delivery_note VARCHAR(500) NOT NULL DEFAULT '''' AFTER delivery_proof_image', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @idx := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND INDEX_NAME = 'idx_orders_shipper_status');
SET @s := IF(@idx = 0, 'ALTER TABLE orders ADD KEY idx_orders_shipper_status (shipper_id, status)', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @idx := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND INDEX_NAME = 'idx_orders_auto_complete');
SET @s := IF(@idx = 0, 'ALTER TABLE orders ADD KEY idx_orders_auto_complete (status, auto_complete_at)', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @fk := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND CONSTRAINT_NAME = 'fk_orders_shipper');
SET @s := IF(@fk = 0, 'ALTER TABLE orders ADD CONSTRAINT fk_orders_shipper FOREIGN KEY (shipper_id) REFERENCES users(id) ON DELETE SET NULL', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @chk := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'order_status_history' AND CONSTRAINT_NAME = 'chk_history_transition');
SET @s := IF(@chk > 0, 'ALTER TABLE order_status_history DROP CHECK chk_history_transition', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

ALTER TABLE order_status_history
  MODIFY COLUMN from_status ENUM('pending', 'preparing', 'handed_over', 'shipping', 'completed', 'cancelled') NULL,
  MODIFY COLUMN to_status ENUM('pending', 'preparing', 'handed_over', 'shipping', 'completed', 'cancelled') NOT NULL;

SET @c := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'order_status_history' AND COLUMN_NAME = 'proof_image_url');
SET @s := IF(@c = 0, 'ALTER TABLE order_status_history ADD COLUMN proof_image_url VARCHAR(2048) NULL AFTER note', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

ALTER TABLE order_status_history ADD CONSTRAINT chk_history_transition CHECK (
  (from_status IS NULL AND to_status = 'pending') OR
  (from_status IS NOT NULL AND (
    (from_status = 'pending' AND to_status IN ('preparing', 'shipping', 'cancelled')) OR
    (from_status = 'preparing' AND to_status IN ('handed_over', 'cancelled')) OR
    (from_status = 'handed_over' AND to_status = 'shipping') OR
    (from_status = 'shipping' AND to_status IN ('shipping', 'completed'))
  ))
);
