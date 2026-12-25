/**
 * DB-005 / LOG-026 migration: add the uniqueness and foreign-key constraints the schema is missing.
 *
 *   UNIQUE carts(user_id)                      one cart per customer (LOG-026: two parallel first requests made two carts)
 *   UNIQUE reviews(product_id, user_id)        one review per customer and product (the app already refuses a second one)
 *   UNIQUE offline_gift_claims(bill_number)    one claim per bill number (NULLs stay allowed)
 *   FK     offline_gift_claims.user_id -> users.id   ON DELETE RESTRICT  (same policy as DB-001)
 *   FK     offline_gift_claims.gift_id -> gifts.id   ON DELETE RESTRICT  (deleteGift now deactivates a gift that has claims)
 *   FK     notifications.user_id       -> users.id   ON DELETE CASCADE   (notifications are disposable)
 *
 * Nothing is ever deleted or "fixed" automatically. Every target is checked first:
 *   - already in place            -> skipped
 *   - duplicates / orphan rows    -> REFUSED, the rows are listed so you can clean them (merge or delete) yourself
 *   - clean                       -> added
 *
 * Usage (from the backend folder):
 *   node scripts/db005_add_constraints.js           dry run: only SELECTs, prints what would happen
 *   node scripts/db005_add_constraints.js --apply   adds the constraints that are clean
 *
 * Take a database backup first. Safe to run twice. Adding a constraint locks the table for a moment.
 */
import { fileURLToPath } from 'url';
import path from 'path';

export const TARGETS = [
  { id: 'carts-user-unique', kind: 'unique', table: 'carts', columns: ['user_id'], name: 'uniq_carts_user_id' },
  { id: 'reviews-product-user-unique', kind: 'unique', table: 'reviews', columns: ['product_id', 'user_id'], name: 'uniq_reviews_product_user' },
  { id: 'claims-bill-unique', kind: 'unique', table: 'offline_gift_claims', columns: ['bill_number'], name: 'uniq_offline_claims_bill_number', ignoreNull: true },
  { id: 'claims-user-fk', kind: 'fk', table: 'offline_gift_claims', column: 'user_id', refTable: 'users', refColumn: 'id', onDelete: 'RESTRICT', name: 'fk_offline_claims_user' },
  { id: 'claims-gift-fk', kind: 'fk', table: 'offline_gift_claims', column: 'gift_id', refTable: 'gifts', refColumn: 'id', onDelete: 'RESTRICT', name: 'fk_offline_claims_gift', nullable: true },
  { id: 'notifications-user-fk', kind: 'fk', table: 'notifications', column: 'user_id', refTable: 'users', refColumn: 'id', onDelete: 'CASCADE', name: 'fk_notifications_user' },
];

const isSafe = (s) => /^[A-Za-z0-9_]+$/.test(s);
const q = (s) => `\`${s}\``;
const SAMPLE = 5;

export const statementFor = (t) => t.kind === 'unique'
  ? `ALTER TABLE ${q(t.table)} ADD UNIQUE INDEX ${q(t.name)} (${t.columns.map(q).join(', ')})`
  : `ALTER TABLE ${q(t.table)} ADD CONSTRAINT ${q(t.name)} FOREIGN KEY (${q(t.column)}) REFERENCES ${q(t.refTable)} (${q(t.refColumn)}) ON DELETE ${t.onDelete} ON UPDATE CASCADE`;

/** Is the constraint already there? `query(sql, params)` returns rows. */
export const alreadyPresent = async (t, query) => {
  if (t.kind === 'unique') {
    const rows = await query(
      `SELECT INDEX_NAME AS name, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS cols
         FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND NON_UNIQUE = 0
        GROUP BY INDEX_NAME`, [t.table]);
    return rows.some((r) => r.name !== 'PRIMARY' && r.cols === t.columns.join(','));
  }
  const rows = await query(
    `SELECT CONSTRAINT_NAME AS name FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?
        AND REFERENCED_TABLE_NAME = ? AND REFERENCED_COLUMN_NAME = ?`, [t.table, t.column, t.refTable, t.refColumn]);
  return rows.length > 0;
};

/** Rows that would make the constraint fail: [{ ...sample }], plus the total count. */
export const findProblems = async (t, query) => {
  for (const s of [t.table, ...(t.columns || [t.column]), t.refTable, t.refColumn].filter(Boolean)) if (!isSafe(s)) throw new Error(`unsafe identifier ${s}`);
  if (t.kind === 'unique') {
    const cols = t.columns.map(q).join(', ');
    const where = t.ignoreNull ? `WHERE ${t.columns.map((c) => `${q(c)} IS NOT NULL`).join(' AND ')}` : '';
    const [{ n }] = await query(`SELECT COUNT(*) AS n FROM (SELECT 1 FROM ${q(t.table)} ${where} GROUP BY ${cols} HAVING COUNT(*) > 1) d`);
    const sample = n ? await query(`SELECT ${cols}, COUNT(*) AS copies FROM ${q(t.table)} ${where} GROUP BY ${cols} HAVING COUNT(*) > 1 ORDER BY copies DESC LIMIT ${SAMPLE}`) : [];
    return { count: Number(n), sample, what: 'duplicate value(s)' };
  }
  const nullFilter = `c.${q(t.column)} IS NOT NULL AND `;
  const [{ n }] = await query(`SELECT COUNT(*) AS n FROM ${q(t.table)} c LEFT JOIN ${q(t.refTable)} r ON r.${q(t.refColumn)} = c.${q(t.column)} WHERE ${nullFilter}r.${q(t.refColumn)} IS NULL`);
  const sample = n ? await query(`SELECT c.${q('id')} AS id, c.${q(t.column)} AS ${q(t.column)} FROM ${q(t.table)} c LEFT JOIN ${q(t.refTable)} r ON r.${q(t.refColumn)} = c.${q(t.column)} WHERE ${nullFilter}r.${q(t.refColumn)} IS NULL LIMIT ${SAMPLE}`) : [];
  return { count: Number(n), sample, what: 'row(s) pointing at a record that does not exist' };
};

/** Inspect every target: { target, state: 'present' | 'blocked' | 'ready', problems?, statement? } */
export const planConstraints = async (query, targets = TARGETS) => {
  const plan = [];
  for (const t of targets) {
    if (await alreadyPresent(t, query)) { plan.push({ target: t, state: 'present' }); continue; }
    const problems = await findProblems(t, query);
    plan.push(problems.count > 0 ? { target: t, state: 'blocked', problems } : { target: t, state: 'ready', statement: statementFor(t) });
  }
  return plan;
};

/** Run the ready statements; a failure is reported and the rest continue. */
export const applyPlan = async (plan, exec, log = console.log) => {
  const done = [], failed = [];
  for (const p of plan.filter((x) => x.state === 'ready')) {
    try { await exec(p.statement); done.push(p.target.id); log(`  added ${p.target.id}`); }
    catch (e) { failed.push({ id: p.target.id, error: e.message }); log(`  FAILED ${p.target.id}: ${e.message}`); }
  }
  return { done, failed };
};

const main = async () => {
  const apply = process.argv.includes('--apply');
  const { default: sequelize } = await import('../config/database.js');
  const query = async (sql, params) => { const [rows] = await sequelize.query(sql, params ? { replacements: params } : undefined); return rows; };
  try {
    const plan = await planConstraints(query);
    console.log(`\nDB-005 / LOG-026 constraints - ${apply ? 'APPLY' : 'DRY RUN (nothing is changed)'}\n`);
    for (const p of plan) {
      const t = p.target;
      if (p.state === 'present') console.log(`  OK        ${t.id}  already in place`);
      else if (p.state === 'ready') console.log(`  READY     ${t.id}  ${p.statement}`);
      else {
        console.log(`  BLOCKED   ${t.id}  ${p.problems.count} ${p.problems.what} - clean these first:`);
        for (const s of p.problems.sample) console.log(`              ${JSON.stringify(s)}`);
      }
    }
    const ready = plan.filter((p) => p.state === 'ready').length, blocked = plan.filter((p) => p.state === 'blocked').length;
    console.log(`\n${ready} ready, ${blocked} blocked, ${plan.filter((p) => p.state === 'present').length} already in place.`);
    if (!apply) { console.log('\nDry run only. Take a backup, fix the blocked ones if you want them, then run again with --apply.'); return; }
    const { done, failed } = await applyPlan(plan, (sql) => sequelize.query(sql));
    console.log(`\nDone: ${done.length} added, ${failed.length} failed, ${blocked} left blocked.`);
    if (failed.length) process.exitCode = 1;
  } finally {
    await sequelize.close();
  }
};

if (process.argv[1] && path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1])) {
  main().catch((e) => { console.error('db005 failed:', e.message); process.exit(1); });
}
