-- =====================================================================
-- Gift cadre master + festival gift sound (2026-12-25)
-- MySQL 8. Run BEFORE the new backend is deployed, and AFTER
-- live_upgrade_2026-12-25.sql (it needs the festival_themes table).
-- Safe to run again: every step first checks whether it is already done.
-- TAKE A BACKUP FIRST (Export > Quick > SQL).
--
-- What it changes (no gift, claim or order is changed or deleted):
--   1. new table gift_cadres (admin panel > Gift Cadres & QR). It stays empty here: the
--      backend adds the 7 current cadres the first time that page is opened.
--   2. gifts.cadre: fixed list (ENUM) -> text, so new cadres can be stored. Values are kept.
--   3. festival_themes.gift_sound: the sound played when a customer wins a gift.
-- =====================================================================

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS `gift_cadres` (
  `id` int NOT NULL AUTO_INCREMENT,
  `code` varchar(40) NOT NULL COMMENT 'Inside the printed QR and in gifts.cadre; never changes',
  `name` varchar(60) NOT NULL,
  `max_amount` decimal(10,2) DEFAULT NULL COMMENT 'Up to and including this bill amount; empty = no upper limit',
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_gift_cadres_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET @sql = IF(
  (SELECT DATA_TYPE FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'gifts' AND COLUMN_NAME = 'cadre') = 'enum',
  'ALTER TABLE `gifts` MODIFY COLUMN `cadre` varchar(40) DEFAULT ''Basic''',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'festival_themes' AND COLUMN_NAME = 'gift_sound') = 0,
  'ALTER TABLE `festival_themes` ADD COLUMN `gift_sound` varchar(500) DEFAULT NULL COMMENT ''Uploaded sound (/uploads/festival/...) of the gift won screen; empty = the app''''s own cracker sound'' AFTER `custom_lottie`',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Check (run after): every column should say 1
SELECT
  (SELECT COUNT(*) FROM information_schema.TABLES  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'gift_cadres') = 1 AS gift_cadres_ok,
  (SELECT DATA_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'gifts' AND COLUMN_NAME = 'cadre') = 'varchar' AS gifts_cadre_ok,
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'festival_themes' AND COLUMN_NAME = 'gift_sound') = 1 AS gift_sound_ok;
