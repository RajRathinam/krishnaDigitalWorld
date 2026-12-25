-- =====================================================================
-- Festival themes of the mobile app (admin panel > Festival Themes)
-- MySQL. Run ONCE. Safe to run before or after the new backend starts:
--   - the backend creates this table by itself at start-up when DB_SYNC is on (the default);
--     run this file when DB_SYNC=false or when you prefer to create it yourself.
--   - until the table exists the app simply shows no festival theme.
-- The 19 festivals (Pongal, Deepavali, ...) are added automatically the first time
-- the admin opens the Festival Themes page; all of them start switched OFF.
-- Take a DB backup first.
-- =====================================================================

CREATE TABLE IF NOT EXISTS festival_themes (
  id               INT NOT NULL AUTO_INCREMENT,
  festival_key     VARCHAR(40)  NOT NULL COMMENT 'Preset key, e.g. pongal, deepavali',
  name             VARCHAR(80)  NOT NULL,
  tamil_name       VARCHAR(120) NULL,
  sort_order       INT NOT NULL DEFAULT 0,
  is_enabled       TINYINT(1) NOT NULL DEFAULT 0,
  start_date       DATE NULL COMMENT 'First day shown (shop time zone); empty = from now',
  end_date         DATE NULL COMMENT 'Last day shown (inclusive); empty = until switched off',
  priority         INT NOT NULL DEFAULT 0 COMMENT 'Higher wins when two festivals overlap',
  greeting         VARCHAR(150) NULL,
  headline         VARCHAR(80)  NULL,
  subtitle         VARCHAR(160) NULL,
  offer_text       VARCHAR(40)  NULL,
  cta_text         VARCHAR(30)  NULL,
  cta_link         VARCHAR(500) NULL,
  cart_message     VARCHAR(200) NULL,
  cart_goal_amount DECIMAL(10,2) NULL COMMENT 'Optional: cart progress bar target (display only)',
  screens          JSON NULL COMMENT '{ home, shop, cart, account, intro } booleans',
  colors           JSON NULL COMMENT '{ primary, secondary, accent, background, text } #RRGGBB',
  animations       JSON NULL COMMENT 'Bundled animation name per slot',
  custom_lottie    JSON NULL COMMENT 'Uploaded Lottie JSON (/uploads/festival/...) or https link per slot',
  updated_by       INT NULL,
  created_at       DATETIME NOT NULL,
  updated_at       DATETIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_festival_themes_key (festival_key),
  KEY idx_festival_themes_live (is_enabled, start_date, end_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Check:
--   DESCRIBE festival_themes;
--   SELECT festival_key, is_enabled, start_date, end_date FROM festival_themes ORDER BY sort_order;   -- after opening the admin page

-- ---------------------------------------------------------------------
-- Undo (only if you go back to the old code):
--   DROP TABLE festival_themes;
--   (uploaded animations are in backend/uploads/festival/ and can be deleted with the table)
-- ---------------------------------------------------------------------
