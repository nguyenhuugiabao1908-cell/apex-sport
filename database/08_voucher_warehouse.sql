-- Voucher Warehouse: public vs secret vouchers, optional total usage limit, and one-time per-account redemption via orders.
-- Safe and idempotent to run multiple times on new and existing MySQL 8.4 databases.
SET NAMES utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE apex_sport;

SET @c := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'coupons' AND COLUMN_NAME = 'is_public');
SET @s := IF(@c = 0, 'ALTER TABLE coupons ADD COLUMN is_public BOOLEAN NOT NULL DEFAULT TRUE AFTER min_order_amount', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @c := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'coupons' AND COLUMN_NAME = 'usage_limit');
SET @s := IF(@c = 0, 'ALTER TABLE coupons ADD COLUMN usage_limit INT UNSIGNED NULL AFTER is_public', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;

SET @chk := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'coupons' AND CONSTRAINT_NAME = 'chk_coupons_usage_limit');
SET @s := IF(@chk = 0, 'ALTER TABLE coupons ADD CONSTRAINT chk_coupons_usage_limit CHECK (usage_limit IS NULL OR usage_limit > 0)', 'DO 0');
PREPARE st FROM @s; EXECUTE st; DEALLOCATE PREPARE st;
