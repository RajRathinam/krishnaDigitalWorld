-- =====================================================================
-- LIVE DB UPGRADE: versionCode 6 schema  ->  current code (2026-12-25)
-- Database: krishna_digital (MySQL 8.0)
--
-- Made by comparing docs/sql/krishna_digital.sql (live dump, 2026-12-25)
-- with the current local database, table by table: columns, indexes,
-- unique keys, foreign keys and collations.
--
-- What it changes (it only ADDS; nothing is dropped, no data is changed):
--   1. 5 new tables : audit_logs, festival_themes, push_campaigns,
--                     review_votes, token_revocations
--   2. users        : new column fcm_token (+ index idx_users_fcm_token)
--   3. notifications: column `type` also allows 'custom'
--   4. 9 performance indexes on notifications, offline_gift_claims,
--      orders, otps, products
--
-- Safe to run again: every step first checks whether it is already done.
-- No seed data needed: the 19 festival themes are added by the backend
-- the first time the admin opens the Festival Themes page.
--
-- HOW: phpMyAdmin > select database krishna_digital > SQL tab > paste > Go
-- TAKE A BACKUP FIRST (Export > Quick > SQL).
-- =====================================================================

SET NAMES utf8mb4;

-- ---------------------------------------------------------------------
-- 1. New tables
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS `audit_logs` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `actor_id` int DEFAULT NULL,
  `actor_role` varchar(20) DEFAULT NULL,
  `action` varchar(80) NOT NULL,
  `entity` varchar(60) DEFAULT NULL,
  `entity_id` varchar(64) DEFAULT NULL,
  `details` json DEFAULT NULL,
  `status_code` int DEFAULT NULL,
  `ip` varchar(64) DEFAULT NULL,
  `request_id` varchar(64) DEFAULT NULL,
  `created_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_audit_created` (`created_at`),
  KEY `idx_audit_actor` (`actor_id`,`created_at`),
  KEY `idx_audit_entity` (`entity`,`entity_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `festival_themes` (
  `id` int NOT NULL AUTO_INCREMENT,
  `festival_key` varchar(40) NOT NULL COMMENT 'Preset key, e.g. pongal, deepavali',
  `name` varchar(80) NOT NULL,
  `tamil_name` varchar(120) DEFAULT NULL,
  `sort_order` int NOT NULL DEFAULT '0',
  `is_enabled` tinyint(1) NOT NULL DEFAULT '0',
  `start_date` date DEFAULT NULL COMMENT 'First day shown (shop time zone); empty = from now',
  `end_date` date DEFAULT NULL COMMENT 'Last day shown (inclusive); empty = until switched off',
  `priority` int NOT NULL DEFAULT '0' COMMENT 'Higher wins when two festivals overlap',
  `greeting` varchar(150) DEFAULT NULL,
  `headline` varchar(80) DEFAULT NULL,
  `subtitle` varchar(160) DEFAULT NULL,
  `offer_text` varchar(40) DEFAULT NULL,
  `cta_text` varchar(30) DEFAULT NULL,
  `cta_link` varchar(500) DEFAULT NULL,
  `cart_message` varchar(200) DEFAULT NULL,
  `cart_goal_amount` decimal(10,2) DEFAULT NULL COMMENT 'Optional: cart progress bar target (display only)',
  `screens` json DEFAULT NULL COMMENT '{ home, shop, cart, account, intro } booleans',
  `colors` json DEFAULT NULL COMMENT '{ primary, secondary, accent, background, text } #RRGGBB',
  `animations` json DEFAULT NULL COMMENT 'Bundled animation name per slot',
  `custom_lottie` json DEFAULT NULL COMMENT 'Uploaded Lottie JSON (/uploads/festival/...) or https link per slot',
  `updated_by` int DEFAULT NULL,
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_festival_themes_key` (`festival_key`),
  KEY `idx_festival_themes_live` (`is_enabled`,`start_date`,`end_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `push_campaigns` (
  `id` int NOT NULL AUTO_INCREMENT,
  `title` varchar(100) NOT NULL,
  `body` varchar(500) NOT NULL,
  `image_url` varchar(500) DEFAULT NULL,
  `link` varchar(500) DEFAULT NULL COMMENT 'In-app route starting with / or an https:// URL, opened when the notification is tapped',
  `target` enum('all','selected') NOT NULL DEFAULT 'all',
  `target_user_ids` json DEFAULT NULL,
  `total_users` int NOT NULL DEFAULT '0' COMMENT 'Users who got the notification in their in-app list',
  `token_count` int NOT NULL DEFAULT '0' COMMENT 'Users with a device token (push attempted)',
  `success_count` int NOT NULL DEFAULT '0',
  `failure_count` int NOT NULL DEFAULT '0',
  `status` enum('sending','sent','partial','failed') NOT NULL DEFAULT 'sending',
  `error_message` varchar(500) DEFAULT NULL,
  `sent_by` int DEFAULT NULL,
  `created_at` datetime NOT NULL,
  `updated_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_push_campaigns_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `review_votes` (
  `id` int NOT NULL AUTO_INCREMENT,
  `review_id` int NOT NULL,
  `user_id` int NOT NULL,
  `created_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_review_votes_review_user` (`review_id`,`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `token_revocations` (
  `id` int NOT NULL AUTO_INCREMENT,
  `user_id` int NOT NULL,
  `jti` varchar(64) DEFAULT NULL,
  `revoke_before` bigint DEFAULT NULL,
  `expires_at` datetime NOT NULL,
  `created_at` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_token_revocations_user` (`user_id`),
  KEY `idx_token_revocations_jti` (`jti`),
  KEY `idx_token_revocations_expires` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------
-- 2. users.fcm_token (Firebase push token) + its index
-- ---------------------------------------------------------------------

SET @sql = IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'fcm_token') = 0,
  'ALTER TABLE `users` ADD COLUMN `fcm_token` varchar(512) DEFAULT NULL AFTER `expo_push_token`',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF(
  (SELECT COUNT(*) FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND INDEX_NAME = 'idx_users_fcm_token') = 0,
  'ALTER TABLE `users` ADD INDEX `idx_users_fcm_token` (`fcm_token`(191))',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ---------------------------------------------------------------------
-- 3. notifications.type: add 'custom' (admin custom push notifications)
--    Only appends a value at the end of the list: existing rows are untouched.
-- ---------------------------------------------------------------------

SET @sql = IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'notifications' AND COLUMN_NAME = 'type'
      AND COLUMN_TYPE LIKE '%''custom''%') = 0,
  'ALTER TABLE `notifications` MODIFY COLUMN `type` enum(''order_shipped'',''order_delivered'',''order_status'',''coupon'',''custom'') NOT NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ---------------------------------------------------------------------
-- 4. Performance indexes (added online: the tables stay usable)
-- ---------------------------------------------------------------------

SET @sql = IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'notifications' AND INDEX_NAME = 'idx_notifications_user_read') = 0,
  'ALTER TABLE `notifications` ADD INDEX `idx_notifications_user_read` (`user_id`,`is_read`)', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'offline_gift_claims' AND INDEX_NAME = 'idx_claims_created') = 0,
  'ALTER TABLE `offline_gift_claims` ADD INDEX `idx_claims_created` (`created_at`)', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'offline_gift_claims' AND INDEX_NAME = 'idx_claims_user_created') = 0,
  'ALTER TABLE `offline_gift_claims` ADD INDEX `idx_claims_user_created` (`user_id`,`created_at`)', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND INDEX_NAME = 'idx_orders_created') = 0,
  'ALTER TABLE `orders` ADD INDEX `idx_orders_created` (`created_at`)', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND INDEX_NAME = 'idx_orders_payment_created') = 0,
  'ALTER TABLE `orders` ADD INDEX `idx_orders_payment_created` (`payment_status`,`created_at`)', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND INDEX_NAME = 'idx_orders_status_created') = 0,
  'ALTER TABLE `orders` ADD INDEX `idx_orders_status_created` (`order_status`,`created_at`)', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND INDEX_NAME = 'idx_orders_user_created') = 0,
  'ALTER TABLE `orders` ADD INDEX `idx_orders_user_created` (`user_id`,`created_at`)', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'otps' AND INDEX_NAME = 'idx_otps_phone_purpose_used') = 0,
  'ALTER TABLE `otps` ADD INDEX `idx_otps_phone_purpose_used` (`phone`,`purpose`,`is_used`)', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = IF((SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND INDEX_NAME = 'idx_products_active_cat_created') = 0,
  'ALTER TABLE `products` ADD INDEX `idx_products_active_cat_created` (`is_active`,`category_id`,`created_at`)', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ---------------------------------------------------------------------
-- Check (run after): every row should say 1
-- ---------------------------------------------------------------------
SELECT
  (SELECT COUNT(*) FROM information_schema.TABLES  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('audit_logs','festival_themes','push_campaigns','review_votes','token_revocations')) = 5 AS new_tables_ok,
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'fcm_token') = 1 AS fcm_token_ok,
  (SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'notifications' AND COLUMN_NAME = 'type' AND COLUMN_TYPE LIKE '%''custom''%') = 1 AS notification_custom_ok,
  (SELECT COUNT(DISTINCT INDEX_NAME) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND INDEX_NAME IN (
     'idx_users_fcm_token','idx_notifications_user_read','idx_claims_created','idx_claims_user_created','idx_orders_created',
     'idx_orders_payment_created','idx_orders_status_created','idx_orders_user_created','idx_otps_phone_purpose_used',
     'idx_products_active_cat_created')) = 10 AS indexes_ok;
