-- Migration 09: VietQR real-time payment verification & 10-minute unpaid order auto-expiration
-- Safe to run multiple times on MySQL 8.4 (apex_sport)
USE apex_sport;

DELIMITER $$
DROP PROCEDURE IF EXISTS migrate_09_qr_payment_flow$$
CREATE PROCEDURE migrate_09_qr_payment_flow()
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'payment_expires_at'
  ) THEN
    ALTER TABLE orders
      ADD COLUMN payment_expires_at DATETIME(3) NULL COMMENT '10-minute payment window for unpaid QR orders' AFTER auto_complete_at,
      ADD KEY idx_orders_payment_expires (status, payment_expires_at);
  END IF;
END$$
DELIMITER ;

CALL migrate_09_qr_payment_flow();
DROP PROCEDURE IF EXISTS migrate_09_qr_payment_flow;
