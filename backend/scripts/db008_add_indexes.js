/**
 * PERF-008 migration: add the indexes the frequent filters and sorts need.
 *
 *   orders               (order_status, created_at)      admin list filtered by status, newest first, dashboard counts
 *   orders               (user_id, created_at)           "my orders" list
 *   orders               (payment_status, created_at)    payment filters, unpaid-order expiry job
 *   orders               (created_at)                    default newest-first sort and date ranges
 *   products             (is_active, category_id, created_at)   storefront listing / category pages
 *   notifications        (user_id, is_read)              unread badge and list
 *   offline_gift_claims  (user_id, created_at)           "already scanned today" check
 *   offline_gift_claims  (created_at)                    admin claims list sort and today filter
 *   otps                 (phone, purpose, is_used)       OTP lookup on every verify
 *
 * An index is skipped when an existing index already starts with the same columns (it serves the same queries).
 * Nothing is dropped. Adding an index only reads the table, no data can block it.
 *
 * Usage (from the backend folder):
 *   node scripts/db008_add_indexes.js           dry run: only reads information_schema, prints the plan
 *   node scripts/db008_add_indexes.js --apply   creates the missing indexes
 *
 * Take a backup first (as for any schema change). The finding asked for EXPLAIN checks on realistic data: with the small
 * development data these indexes are correct by query pattern but their speed-up cannot be measured here - run EXPLAIN on a
 * production-sized copy if you want proof. Safe to run twice.
 */
import { fileURLToPath } from 'url';
import path from 'path';

export const INDEXES = [
  { table: 'orders', name: 'idx_orders_status_created', columns: ['order_status', 'created_at'] },
  { table: 'orders', name: 'idx_orders_user_created', columns: ['user_id', 'created_at'] },
  { table: 'orders', name: 'idx_orders_payment_created', columns: ['payment_status', 'created_at'] },
  { table: 'orders', name: 'idx_orders_created', columns: ['created_at'] },
  { table: 'products', name: 'idx_products_active_cat_created', columns: ['is_active', 'category_id', 'created_at'] },
  { table: 'notifications', name: 'idx_notifications_user_read', columns: ['user_id', 'is_read'] },
  { table: 'offline_gift_claims', name: 'idx_claims_user_created', columns: ['user_id', 'created_at'] },
  { table: 'offline_gift_claims', name: 'idx_claims_created', columns: ['created_at'] },
  { table: 'otps', name: 'idx_otps_phone_purpose_used', columns: ['phone', 'purpose', 'is_used'] },
];

const isSafe = (s) => /^[A-Za-z0-9_]+$/.test(s);
const q = (s) => `\`${s}\``;

export const statementFor = (ix) => `ALTER TABLE ${q(ix.table)} ADD INDEX ${q(ix.name)} (${ix.columns.map(q).join(', ')})`;

/** Existing indexes of a table: [{ name, cols: ['a','b'] }]. `query(sql, params)` returns rows. */
export const readIndexes = async (table, query) => {
  const rows = await query(
    `SELECT INDEX_NAME AS name, COLUMN_NAME AS col, SEQ_IN_INDEX AS seq
       FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? ORDER BY INDEX_NAME, SEQ_IN_INDEX`, [table]);
  const map = new Map();
  for (const r of rows) { if (!map.has(r.name)) map.set(r.name, []); map.get(r.name)[Number(r.seq) - 1] = r.col; }
  return [...map].map(([name, cols]) => ({ name, cols }));
};

/** Does an existing index start with these columns (in this order)? Returns its name or null. */
export const coveringIndex = (existing, columns) =>
  (existing.find((i) => columns.every((c, k) => i.cols[k] === c)) || {}).name || null;

/** Does the column exist in the table? (a missing column makes the index impossible - reported, not attempted) */
const columnsExist = async (ix, query) => {
  const rows = await query(`SELECT COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`, [ix.table]);
  const have = new Set(rows.map((r) => r.c));
  return ix.columns.filter((c) => !have.has(c));
};

export const planIndexes = async (query, indexes = INDEXES) => {
  const plan = [];
  for (const ix of indexes) {
    if (![ix.table, ix.name, ...ix.columns].every(isSafe)) throw new Error(`unsafe identifier in ${ix.name}`);
    const missing = await columnsExist(ix, query);
    if (missing.length) { plan.push({ index: ix, state: 'missing-column', missing }); continue; }
    const covered = coveringIndex(await readIndexes(ix.table, query), ix.columns);
    plan.push(covered ? { index: ix, state: 'covered', by: covered } : { index: ix, state: 'ready', statement: statementFor(ix) });
  }
  return plan;
};

export const applyPlan = async (plan, exec, log = console.log) => {
  const done = [], failed = [];
  for (const p of plan.filter((x) => x.state === 'ready')) {
    try { await exec(p.statement); done.push(p.index.name); log(`  created ${p.index.table}.${p.index.name}`); }
    catch (e) { failed.push({ name: p.index.name, error: e.message }); log(`  FAILED ${p.index.name}: ${e.message}`); }
  }
  return { done, failed };
};

const main = async () => {
  const apply = process.argv.includes('--apply');
  const { default: sequelize } = await import('../config/database.js');
  const query = async (sql, params) => { const [rows] = await sequelize.query(sql, params ? { replacements: params } : undefined); return rows; };
  try {
    const plan = await planIndexes(query);
    console.log(`\nPERF-008 indexes - ${apply ? 'APPLY' : 'DRY RUN (nothing is changed)'}\n`);
    for (const p of plan) {
      const ix = p.index;
      if (p.state === 'covered') console.log(`  OK       ${ix.table}(${ix.columns.join(', ')})  already served by index ${p.by}`);
      else if (p.state === 'missing-column') console.log(`  SKIPPED  ${ix.table}(${ix.columns.join(', ')})  column(s) not in the table: ${p.missing.join(', ')}`);
      else console.log(`  READY    ${p.statement}`);
    }
    const ready = plan.filter((p) => p.state === 'ready').length;
    console.log(`\n${ready} to create, ${plan.filter((p) => p.state === 'covered').length} already covered, ${plan.filter((p) => p.state === 'missing-column').length} skipped.`);
    if (!apply) { console.log('\nDry run only. Take a backup, then run again with --apply.'); return; }
    const { done, failed } = await applyPlan(plan, (sql) => sequelize.query(sql));
    console.log(`\nDone: ${done.length} created, ${failed.length} failed.`);
    if (failed.length) process.exitCode = 1;
  } finally {
    await sequelize.close();
  }
};

if (process.argv[1] && path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1])) {
  main().catch((e) => { console.error('db008 failed:', e.message); process.exit(1); });
}
