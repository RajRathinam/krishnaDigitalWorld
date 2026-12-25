// 0007 - festival_themes table (mobile app festival themes, admin > Festival Themes).
// Same SQL as docs/sql/festival_themes.sql. Skipped when the table is already there (sequelize.sync creates it with DB_SYNC on).
// The festival rows themselves are added by the backend (controllers/festivalThemeController.js ensurePresets).
export const description = 'festival_themes (mobile app festival themes)';

const hasTable = async (query, table) =>
  (await query('SELECT 1 AS x FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ? LIMIT 1', [table])).length > 0;

export const up = async ({ query, exec, log }) => {
  if (await hasTable(query, 'festival_themes')) { log('festival_themes already exists'); return; }
  await exec(`CREATE TABLE festival_themes (
    id INT NOT NULL AUTO_INCREMENT,
    festival_key VARCHAR(40) NOT NULL,
    name VARCHAR(80) NOT NULL,
    tamil_name VARCHAR(120) NULL,
    sort_order INT NOT NULL DEFAULT 0,
    is_enabled TINYINT(1) NOT NULL DEFAULT 0,
    start_date DATE NULL,
    end_date DATE NULL,
    priority INT NOT NULL DEFAULT 0,
    greeting VARCHAR(150) NULL,
    headline VARCHAR(80) NULL,
    subtitle VARCHAR(160) NULL,
    offer_text VARCHAR(40) NULL,
    cta_text VARCHAR(30) NULL,
    cta_link VARCHAR(500) NULL,
    cart_message VARCHAR(200) NULL,
    cart_goal_amount DECIMAL(10,2) NULL,
    screens JSON NULL,
    colors JSON NULL,
    animations JSON NULL,
    custom_lottie JSON NULL,
    updated_by INT NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_festival_themes_key (festival_key),
    KEY idx_festival_themes_live (is_enabled, start_date, end_date)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  log('created festival_themes');
};

export const down = async ({ query, exec, log }) => {
  if (await hasTable(query, 'festival_themes')) { await exec('DROP TABLE festival_themes'); log('dropped festival_themes'); }
};
