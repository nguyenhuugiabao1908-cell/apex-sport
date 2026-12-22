-- Add Shopee/Lazada-style multi-address book (2-tier post-merger administrative structure: Province/City -> Ward/Commune/Special Zone).
-- Safe to run on an existing database without modifying or deleting existing orders or users.
USE apex_sport;
CREATE TABLE IF NOT EXISTS user_addresses (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  public_code VARCHAR(40) NOT NULL UNIQUE,
  user_id BIGINT UNSIGNED NOT NULL,
  recipient_name VARCHAR(120) NOT NULL,
  recipient_phone VARCHAR(20) NOT NULL,
  province_code VARCHAR(10) NOT NULL DEFAULT '',
  province_name VARCHAR(120) NOT NULL DEFAULT '',
  ward_code VARCHAR(20) NOT NULL DEFAULT '',
  ward_name VARCHAR(120) NOT NULL DEFAULT '',
  street_address VARCHAR(300) NOT NULL,
  full_address VARCHAR(500) NOT NULL,
  address_type ENUM('home', 'office') NOT NULL DEFAULT 'home',
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY idx_user_addresses_user (user_id, is_default, id),
  CONSTRAINT fk_user_addresses_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_ua_recipient CHECK (CHAR_LENGTH(TRIM(recipient_name)) > 0 AND CHAR_LENGTH(TRIM(recipient_phone)) > 0),
  CONSTRAINT chk_ua_address CHECK (CHAR_LENGTH(TRIM(street_address)) > 0 AND CHAR_LENGTH(TRIM(full_address)) >= 10)
) ENGINE=InnoDB;
