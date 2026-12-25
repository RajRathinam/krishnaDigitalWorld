-- =====================================================================
-- Firebase (FCM) push notifications + admin custom notifications
-- MySQL. Run ONCE, BEFORE starting the new backend code
-- (the new code reads users.fcm_token; without the column every user query fails).
-- Take a DB backup first.
-- =====================================================================

-- 1. Device token for Firebase Cloud Messaging (the old expo_push_token column is kept, no longer used)
ALTER TABLE users
  ADD COLUMN fcm_token VARCHAR(512) NULL
  COMMENT 'Firebase Cloud Messaging device token for mobile push'
  AFTER expo_push_token;

CREATE INDEX idx_users_fcm_token ON users (fcm_token(191));

-- 2. New notification type 'custom' (admin panel notifications in the app's list)
ALTER TABLE notifications
  MODIFY COLUMN type ENUM('order_shipped','order_delivered','order_status','coupon','custom') NOT NULL;

-- 3. History of notifications sent from the admin panel
CREATE TABLE IF NOT EXISTS push_campaigns (
  id              INT NOT NULL AUTO_INCREMENT,
  title           VARCHAR(100) NOT NULL,
  body            VARCHAR(500) NOT NULL,
  image_url       VARCHAR(500) NULL,
  link            VARCHAR(500) NULL COMMENT 'In-app route starting with / or an https:// URL',
  target          ENUM('all','selected') NOT NULL DEFAULT 'all',
  target_user_ids JSON NULL,
  total_users     INT NOT NULL DEFAULT 0 COMMENT 'Users who got it in their in-app list',
  token_count     INT NOT NULL DEFAULT 0 COMMENT 'Users with a device token (push attempted)',
  success_count   INT NOT NULL DEFAULT 0,
  failure_count   INT NOT NULL DEFAULT 0,
  status          ENUM('sending','sent','partial','failed') NOT NULL DEFAULT 'sending',
  error_message   VARCHAR(500) NULL,
  sent_by         INT NULL,
  created_at      DATETIME NOT NULL,
  updated_at      DATETIME NOT NULL,
  PRIMARY KEY (id),
  KEY idx_push_campaigns_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Check:
--   SHOW COLUMNS FROM users LIKE 'fcm_token';
--   SHOW COLUMNS FROM notifications LIKE 'type';
--   DESCRIBE push_campaigns;

-- ---------------------------------------------------------------------
-- Undo (only if you go back to the old code):
--   DROP TABLE push_campaigns;
--   DELETE FROM notifications WHERE type = 'custom';
--   ALTER TABLE notifications MODIFY COLUMN type ENUM('order_shipped','order_delivered','order_status','coupon') NOT NULL;
--   DROP INDEX idx_users_fcm_token ON users;
--   ALTER TABLE users DROP COLUMN fcm_token;
-- ---------------------------------------------------------------------
