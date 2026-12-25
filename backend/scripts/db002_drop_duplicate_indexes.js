/**
 * DB-002 migration: drop duplicate indexes (the "_2" copies that repeated `sequelize.sync({ alter: true })` runs created,
 * e.g. users.phone and users.phone_2). Every duplicate index slows down writes and wastes space; MySQL also has a limit of
 * 64 indexes per table.
 *
 * A duplicate is an index with exactly the same columns (same order, same prefix length) and the same uniqueness as another
 * index of the same table. One index of each group is kept (the one whose name is the plain column name, otherwise the one
 * without a numeric "_N" suffix, otherwise the shortest name); the others are dropped. PRIMARY is never touched. Foreign key
 * support is never lost: the kept index has the same columns, and MySQL refuses to drop an index a foreign key still needs.
 *
 * Usage (from the backend folder):
 *   node scripts/db002_drop_duplicate_indexes.js           dry run: only reads information_schema, prints the plan
 *   node scripts/db002_drop_duplicate_indexes.js --apply   executes it (one ALTER TABLE ... DROP INDEX per duplicate)
 *
 * Take a database backup first. Safe to run twice (nothing left to drop the second time).
 */
import { fileURLToPath } from 'url';
import path from 'path';

const isSafe = (s) => /^[A-Za-z0-9_]+$/.test(s);
const q = (s) => `\`${s}\``;

/** Index columns of the current schema as rows { table, name, nonUnique, seq, column, subPart }. */
export const readIndexRows = (query) => query(
  `SELECT TABLE_NAME AS \`table\`, INDEX_NAME AS name, NON_UNIQUE AS nonUnique, SEQ_IN_INDEX AS seq,
          COLUMN_NAME AS \`column\`, SUB_PART AS subPart, INDEX_TYPE AS type
     FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
    ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX`
);

/** Group the rows into indexes: [{ table, name, nonUnique, type, signature }]. */
export const buildIndexes = (rows) => {
  const map = new Map();
  for (const r of rows) {
    const key = `${r.table}\u0000${r.name}`;
    if (!map.has(key)) map.set(key, { table: r.table, name: r.name, nonUnique: Number(r.nonUnique), type: r.type || 'BTREE', cols: [] });
    map.get(key).cols[Number(r.seq) - 1] = `${r.column}${r.subPart ? `(${r.subPart})` : ''}`;
  }
  return [...map.values()].map((i) => ({ ...i, signature: `${i.type}|${i.nonUnique}|${i.cols.join(',')}` }));
};

/** Which index of a duplicate group to keep: plain column-name > no numeric suffix > shortest > alphabetical. */
export const pickKeeper = (group) => {
  const score = (i) => [
    i.cols.length === 1 && i.name === i.cols[0] ? 0 : 1,
    /_\d+$/.test(i.name) ? 1 : 0,
    i.name.length,
    i.name,
  ];
  return [...group].sort((a, b) => {
    const x = score(a), y = score(b);
    for (let k = 0; k < x.length; k++) if (x[k] !== y[k]) return x[k] < y[k] ? -1 : 1;
    return 0;
  })[0];
};

/** The plan: for every group of identical indexes, the one that stays and the ones that go. Nothing is executed. */
export const planDrops = (indexes) => {
  const groups = new Map();
  for (const i of indexes) {
    if (i.name === 'PRIMARY') continue;
    if (!isSafe(i.table) || !isSafe(i.name)) continue; // never build SQL from odd names
    if (i.type === 'FULLTEXT' || i.type === 'SPATIAL') continue;
    const key = `${i.table}\u0000${i.signature}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(i);
  }
  const plan = [];
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const keep = pickKeeper(group);
    for (const drop of group.filter((i) => i !== keep)) {
      plan.push({
        table: drop.table, drop: drop.name, keep: keep.name, columns: drop.cols.join(', '), unique: drop.nonUnique === 0,
        statement: `ALTER TABLE ${q(drop.table)} DROP INDEX ${q(drop.name)}`,
      });
    }
  }
  return plan.sort((a, b) => a.table.localeCompare(b.table) || a.drop.localeCompare(b.drop));
};

/** Execute the plan; failures (for example an index a foreign key needs) are reported and skipped. */
export const applyPlan = async (plan, exec, log = console.log) => {
  const done = [], failed = [];
  for (const step of plan) {
    try { await exec(step.statement); done.push(step); log(`  dropped ${step.table}.${step.drop} (kept ${step.keep})`); }
    catch (e) { failed.push({ ...step, error: e.message }); log(`  FAILED ${step.table}.${step.drop}: ${e.message}`); }
  }
  return { done, failed };
};

const main = async () => {
  const apply = process.argv.includes('--apply');
  const { default: sequelize } = await import('../config/database.js');
  const query = async (sql) => { const [rows] = await sequelize.query(sql); return rows; };
  try {
    const plan = planDrops(buildIndexes(await readIndexRows(query)));
    console.log(`\nDB-002 duplicate indexes - ${apply ? 'APPLY' : 'DRY RUN (nothing is changed)'}\n`);
    if (plan.length === 0) { console.log('No duplicate indexes found. Nothing to do.'); return; }
    for (const s of plan) console.log(`${s.table.padEnd(22)} drop ${s.drop.padEnd(28)} keep ${s.keep.padEnd(24)} (${s.unique ? 'UNIQUE ' : ''}${s.columns})`);
    console.log(`\n${plan.length} duplicate index(es) in ${new Set(plan.map((p) => p.table)).size} table(s).`);
    if (!apply) { console.log('\nDry run only. Take a backup, then run again with --apply.'); return; }
    console.log('\nApplying...');
    const { done, failed } = await applyPlan(plan, (sql) => sequelize.query(sql));
    console.log(`\nDone: ${done.length} dropped, ${failed.length} failed.`);
    if (failed.length) process.exitCode = 1;
  } finally {
    await sequelize.close();
  }
};

if (process.argv[1] && path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1])) {
  main().catch((e) => { console.error('db002 failed:', e.message); process.exit(1); });
}
