// 0008 - gift cadre master (admin > Gift Cadres & QR) and the festival gift sound. Same changes as docs/sql/gift_cadres_and_sound.sql.
// No "down": gifts may already use cadres that the old ENUM does not know.
export const description = 'gift_cadres table, gifts.cadre as text, festival_themes.gift_sound';

const columnType = async (query, table, column) =>
  (await query('SELECT DATA_TYPE AS t FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ? LIMIT 1', [table, column]))[0]?.t || null;

export const up = async ({ query, exec, log }) => {
  await exec(`CREATE TABLE IF NOT EXISTS gift_cadres (
    id INT NOT NULL AUTO_INCREMENT,
    code VARCHAR(40) NOT NULL,
    name VARCHAR(60) NOT NULL,
    max_amount DECIMAL(10,2) NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_gift_cadres_code (code)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  if (String(await columnType(query, 'gifts', 'cadre')).toLowerCase() === 'enum') {
    await exec("ALTER TABLE gifts MODIFY COLUMN cadre VARCHAR(40) NULL DEFAULT 'Basic'");
    log('gifts.cadre: ENUM -> VARCHAR(40)');
  }
  if (!(await columnType(query, 'festival_themes', 'gift_sound'))) {
    await exec('ALTER TABLE festival_themes ADD COLUMN gift_sound VARCHAR(500) NULL AFTER custom_lottie');
    log('festival_themes.gift_sound added');
  }
};
