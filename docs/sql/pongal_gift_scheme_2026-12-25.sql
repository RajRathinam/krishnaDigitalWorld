-- =====================================================================
-- Pongal scratch scheme (docs/PONGAL SCRATCH SCHEME (1).xlsx), 2026-12-25
-- MySQL 8. Needs the gift_cadres table (gift_cadres_and_sound.sql) first.
-- TAKE A BACKUP FIRST (Export > Quick > SQL).
-- Safe to run again: it does not add the same gift twice.
--
-- What it changes:
--   1. Cadres: exactly these 5 (upper limit belongs to the cadre; the highest has no limit,
--      so every bill amount has a cadre):
--        Basic    up to 5,000
--        Standard 5,000.01 - 15,000
--        Elite    15,000.01 - 30,000
--        Luxury   30,000.01 - 50,000
--        Platinum above 50,000   (the sheet says 50,000 - 75,000)
--      Other cadres are removed. Their (old) gifts move: Economy -> Standard,
--      Premium -> Luxury, any other -> Basic.
--   2. Every gift that is not in the sheet is set inactive (none is deleted, so old
--      claims and orders keep showing their gift).
--   3. The 18 gifts of the sheet are added (no image) and active.
-- =====================================================================

SET NAMES utf8mb4;
START TRANSACTION;

-- 1. the 18 gifts of the sheet
DROP TEMPORARY TABLE IF EXISTS tmp_pongal_gifts;
CREATE TEMPORARY TABLE tmp_pongal_gifts (
  product_name varchar(255) NOT NULL,
  product_code varchar(100) NULL,
  cadre varchar(40) NOT NULL
) DEFAULT CHARSET=utf8mb4;

INSERT INTO tmp_pongal_gifts (product_name, product_code, cadre) VALUES
  -- BASIC (1 to 5000)
  ('NAKODA - SIRI JUG', NULL, 'Basic'),
  ('SS SILVER - WATER BOTTLE (SS)', NULL, 'Basic'),
  ('DIWALI STOOL WEB - PLASTIC STOOL', NULL, 'Basic'),
  ('MILTON HOTBOX FLORA 500', NULL, 'Basic'),
  -- STANDARD (5000 to 15000)
  ('NATIONAL - TEAPOY PLASTIC', NULL, 'Standard'),
  ('MILTON HOTBOX - FLORA 1000ML', NULL, 'Standard'),
  ('SUPER MOM - LIORA 2 PCS PUNCH LOCK', NULL, 'Standard'),
  ('LIORA SUPER MOM - 2 PCS CONTAINER SET', NULL, 'Standard'),
  ('SUPER MOM - 2 PCS CONTAINER SET TWIST', NULL, 'Standard'),
  -- ELITE (15000 to 30000)
  ('NATIONAL - PLASTIC CHAIR', NULL, 'Elite'),
  ('MAX - 3 PCS CONTAINER SET', NULL, 'Elite'),
  ('MILTON - HOTBOX 1500ML', NULL, 'Elite'),
  -- LUXURY (30000 to 50000)
  ('IMPEX - KETTLE 1.5 LIT', NULL, 'Luxury'),
  ('MILTON JR GIFT SET', 'HAF3956', 'Luxury'),
  ('MILTON - HOTBOX 1500ML', NULL, 'Luxury'),
  -- PLATINUM (50000 to 75000)
  ('GREEN CHEF - MIXIE 4 JAR', NULL, 'Platinum'),
  ('GREEN CHEF - INDUCTION', NULL, 'Platinum'),
  ('IMPEX - INDUCTION', NULL, 'Platinum');

-- 2. old gifts of cadres that go away get one of the 5 cadres
UPDATE gifts
   SET cadre = CASE cadre WHEN 'Economy' THEN 'Standard' WHEN 'Premium' THEN 'Luxury' ELSE 'Basic' END,
       updated_at = NOW()
 WHERE cadre IS NULL OR cadre NOT IN ('Basic', 'Standard', 'Elite', 'Luxury', 'Platinum');

-- 3. the 5 cadres
DELETE FROM gift_cadres WHERE code NOT IN ('Basic', 'Standard', 'Elite', 'Luxury', 'Platinum');
INSERT INTO gift_cadres (code, name, max_amount, created_at, updated_at) VALUES
  ('Basic', 'Basic', 5000.00, NOW(), NOW()),
  ('Standard', 'Standard', 15000.00, NOW(), NOW()),
  ('Elite', 'Elite', 30000.00, NOW(), NOW()),
  ('Luxury', 'Luxury', 50000.00, NOW(), NOW()),
  ('Platinum', 'Platinum', NULL, NOW(), NOW())
ON DUPLICATE KEY UPDATE name = VALUES(name), max_amount = VALUES(max_amount), updated_at = NOW();

-- 4. every gift that is not in the sheet: inactive
UPDATE gifts g
  LEFT JOIN tmp_pongal_gifts t ON t.product_name = g.product_name AND t.cadre = g.cadre
   SET g.status = 0, g.updated_at = NOW()
 WHERE t.product_name IS NULL AND g.status <> 0;

-- 5. the sheet's gifts: added once, active
INSERT INTO gifts (product_name, product_code, image, status, cadre, created_at, updated_at)
SELECT t.product_name, t.product_code, NULL, 1, t.cadre, NOW(), NOW()
  FROM tmp_pongal_gifts t
 WHERE NOT EXISTS (SELECT 1 FROM gifts g WHERE g.product_name = t.product_name AND g.cadre = t.cadre);

UPDATE gifts g
  JOIN tmp_pongal_gifts t ON t.product_name = g.product_name AND t.cadre = g.cadre
   SET g.status = 1, g.updated_at = NOW()
 WHERE g.status <> 1;

DROP TEMPORARY TABLE tmp_pongal_gifts;
COMMIT;

-- Check (run after): 5 cadres, and active gifts per cadre = 4, 5, 3, 3, 3
SELECT c.code, c.name, c.max_amount,
       (SELECT COUNT(*) FROM gifts g WHERE g.cadre = c.code AND g.status = 1) AS active_gifts
  FROM gift_cadres c
 ORDER BY c.max_amount IS NULL, c.max_amount;
