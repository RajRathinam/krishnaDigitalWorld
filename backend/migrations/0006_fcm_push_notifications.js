// 0006 - Firebase (FCM) push: users.fcm_token, notifications.type 'custom', push_campaigns table (admin custom notifications).
// Same SQL as docs/sql/fcm_push_notifications.sql. Every step is skipped when it is already there, so it is safe to run after the SQL file.
export const description = 'FCM push token, custom notifications, push_campaigns';

const hasColumn = async (query, table, column) =>
  (await query('SELECT 1 AS x FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ? LIMIT 1', [table, column])).length > 0;
const hasIndex = async (query, table, index) =>
  (await query('SELECT 1 AS x FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ? LIMIT 1', [table, index])).length > 0;
const hasTable = async (query, table) =>
  (await query('SELECT 1 AS x FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ? LIMIT 1', [table])).length > 0;

export const up = async ({ query, exec, log }) => {
  if (!(await hasColumn(query, 'users', 'fcm_token'))) {
    await exec("ALTER TABLE users ADD COLUMN fcm_token VARCHAR(512) NULL COMMENT 'Firebase Cloud Messaging device token for mobile push' AFTER expo_push_token");
    log('added users.fcm_token');
  }
  if (!(await hasIndex(query, 'users', 'idx_users_fcm_token'))) {
    await exec('CREATE INDEX idx_users_fcm_token ON users (fcm_token(191))');
    log('added idx_users_fcm_token');
  }
  const [typeCol] = await query("SELECT column_type AS t FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'notifications' AND column_name = 'type'");
  if (typeCol && !String(typeCol.t).includes("'custom'")) {
    await exec("ALTER TABLE notifications MODIFY COLUMN type ENUM('order_shipped','order_delivered','order_status','coupon','custom') NOT NULL");
    log("notifications.type now allows 'custom'");
  }
  if (!(await hasTable(query, 'push_campaigns'))) {
    await exec(`CREATE TABLE push_campaigns (
      id INT NOT NULL AUTO_INCREMENT,
      title VARCHAR(100) NOT NULL,
      body VARCHAR(500) NOT NULL,
      image_url VARCHAR(500) NULL,
      link VARCHAR(500) NULL,
      target ENUM('all','selected') NOT NULL DEFAULT 'all',
      target_user_ids JSON NULL,
      total_users INT NOT NULL DEFAULT 0,
      token_count INT NOT NULL DEFAULT 0,
      success_count INT NOT NULL DEFAULT 0,
      failure_count INT NOT NULL DEFAULT 0,
      status ENUM('sending','sent','partial','failed') NOT NULL DEFAULT 'sending',
      error_message VARCHAR(500) NULL,
      sent_by INT NULL,
      created_at DATETIME NOT NULL,
      updated_at DATETIME NOT NULL,
      PRIMARY KEY (id),
      KEY idx_push_campaigns_created (created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    log('created push_campaigns');
  }
};

export const down = async ({ query, exec, log }) => {
  if (await hasTable(query, 'push_campaigns')) { await exec('DROP TABLE push_campaigns'); log('dropped push_campaigns'); }
  await exec("DELETE FROM notifications WHERE type = 'custom'");
  await exec("ALTER TABLE notifications MODIFY COLUMN type ENUM('order_shipped','order_delivered','order_status','coupon') NOT NULL");
  if (await hasIndex(query, 'users', 'idx_users_fcm_token')) await exec('DROP INDEX idx_users_fcm_token ON users');
  if (await hasColumn(query, 'users', 'fcm_token')) { await exec('ALTER TABLE users DROP COLUMN fcm_token'); log('dropped users.fcm_token'); }
};
