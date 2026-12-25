/**
 * DB-001 migration: stop deleting a user from silently deleting that user's
 * orders, reviews and user coupons.
 *
 * Changes the foreign keys orders.user_id, reviews.user_id and user_coupons.user_id
 * (-> users.id) from ON DELETE CASCADE to ON DELETE RESTRICT.
 * Left alone on purpose: carts.user_id and otps.phone (disposable data, CASCADE is right),
 * reviews.product_id (deleting a product removes its reviews), products.seller_id (SET NULL).
 *
 * Usage (from the backend folder):
 *   node scripts/db001_restrict_user_fks.js           dry run: only reads information_schema, prints the plan
 *   node scripts/db001_restrict_user_fks.js --apply   executes it
 *
 * Take a database backup first and run it at a quiet time: MySQL cannot drop and re-add a
 * foreign key atomically, so each table has a short moment without the constraint.
 * The script checks for orphan rows before touching anything and, if re-adding fails,
 * puts the original constraint back. Safe to run twice (already-RESTRICT keys are skipped).
 */
import { fileURLToPath } from 'url';
import path from 'path';

export const TARGETS = [
  { table: 'orders', column: 'user_id' },
  { table: 'reviews', column: 'user_id' },
  { table: 'user_coupons', column: 'user_id' },
];
const REF_TABLE = 'users';
const REF_COLUMN = 'id';
const TARGET_RULE = 'RESTRICT';
const isSafe = (s) => /^[A-Za-z0-9_]+$/.test(s);
const q = (s) => `\`${s}\``;

/** Current FK (name, delete rule) for each target. `query(sql, params)` must return rows. */
export const inspectForeignKeys = async (query) => {
  const out = [];
  for (const t of TARGETS) {
    const rows = await query(
      `SELECT k.CONSTRAINT_NAME AS name, r.DELETE_RULE AS deleteRule, r.UPDATE_RULE AS updateRule
         FROM information_schema.KEY_COLUMN_USAGE k
         JOIN information_schema.REFERENTIAL_CONSTRAINTS r
           ON r.CONSTRAINT_NAME = k.CONSTRAINT_NAME AND r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA
        WHERE k.TABLE_SCHEMA = DATABASE() AND k.TABLE_NAME = ? AND k.COLUMN_NAME = ?
          AND k.REFERENCED_TABLE_NAME = ? AND k.REFERENCED_COLUMN_NAME = ?`,
      [t.table, t.column, REF_TABLE, REF_COLUMN]
    );
    out.push({ ...t, current: rows[0] || null });
  }
  return out;
};

const addStatement = (name, t, rule, updateRule = 'CASCADE') =>
  `ALTER TABLE ${q(t.table)} ADD CONSTRAINT ${q(name)} FOREIGN KEY (${q(t.column)}) ` +
  `REFERENCES ${q(REF_TABLE)} (${q(REF_COLUMN)}) ON DELETE ${rule} ON UPDATE ${updateRule}`;

/** Statements that would run, in order, per target (nothing is executed). */
export const planChanges = (inspected) => inspected.map((t) => {
  if (!t.current) return { ...t, action: 'missing', statements: [] };
  if (t.current.deleteRule === TARGET_RULE) return { ...t, action: 'skip', statements: [] };
  const newName = `fk_${t.table}_${t.column}_restrict`;
  return {
    ...t,
    action: 'change',
    newName,
    statements: [
      `ALTER TABLE ${q(t.table)} DROP FOREIGN KEY ${q(t.current.name)}`,
      addStatement(newName, t, TARGET_RULE),
    ],
    restore: addStatement(t.current.name, t, t.current.deleteRule, t.current.updateRule || 'CASCADE'),
  };
});

/** Run the plan. `exec(sql)` runs one statement; `query(sql, params)` returns rows. */
export const applyPlan = async (plan, { exec, query, log = () => {} }) => {
  const results = [];
  for (const p of plan) {
    if (p.action !== 'change') { results.push({ table: p.table, status: p.action }); continue; }
    if (![p.table, p.column, p.newName, p.current.name].every(isSafe)) throw new Error('unsafe identifier');
    const [orphans] = await query(
      `SELECT COUNT(*) AS n FROM ${q(p.table)} c LEFT JOIN ${q(REF_TABLE)} u ON u.${q(REF_COLUMN)} = c.${q(p.column)} ` +
      `WHERE c.${q(p.column)} IS NOT NULL AND u.${q(REF_COLUMN)} IS NULL`
    );
    if (Number(orphans.n) > 0) throw new Error(`${p.table}.${p.column}: ${orphans.n} orphan row(s); fix them first. Nothing changed for this table.`);
    log(`${p.table}: dropping ${p.current.name} (${p.current.deleteRule})`);
    await exec(p.statements[0]);
    try {
      await exec(p.statements[1]);
    } catch (err) {
      log(`${p.table}: adding the new key failed (${err.message}); restoring the original`);
      await exec(p.restore);
      throw new Error(`${p.table}: change failed and the original constraint was restored. ${err.message}`);
    }
    results.push({ table: p.table, status: 'changed' });
  }
  return results;
};

const main = async () => {
  const apply = process.argv.includes('--apply');
  const { default: sequelize } = await import('../config/database.js');
  const query = async (sql, replacements = []) => sequelize.query(sql, { replacements, type: 'SELECT' });
  const exec = (sql) => sequelize.query(sql, { type: 'RAW' });
  try {
    const plan = planChanges(await inspectForeignKeys(query));
    for (const p of plan) {
      console.log(`${p.table}.${p.column}: ${p.current ? p.current.name + ' ON DELETE ' + p.current.deleteRule : 'no foreign key found'} -> ${p.action}`);
      if (!apply) p.statements.forEach((s) => console.log('   ' + s));
    }
    if (!apply) { console.log('\nDry run only. Re-run with --apply to execute.'); return; }
    console.log(await applyPlan(plan, { exec, query, log: console.log }));
  } finally {
    await sequelize.close();
  }
};

if (process.argv[1] && path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1])) {
  main().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
}
