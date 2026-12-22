-- Run once in MySQL Workbench with the root account. Safe to run again; keeps all data.
-- tier_override: NULL = automatic tier by spending, 0..4 = tier chosen by Admin.
USE apex_sport;
SET @sql = IF((SELECT COUNT(*) FROM information_schema.columns
               WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'tier_override') = 0,
  'ALTER TABLE users ADD COLUMN tier_override TINYINT UNSIGNED NULL', 'SELECT 1');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
SHOW COLUMNS FROM users LIKE 'tier_override';
