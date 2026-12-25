// 0005 - PERF-008: indexes for the frequent filters and sorts. Reversible.
import { INDEXES, planIndexes, applyPlan } from '../scripts/db008_add_indexes.js';
export const description = 'performance indexes (PERF-008)';

export const up = async ({ query, exec, log }) => {
  const plan = await planIndexes((sql, params) => query(sql, params));
  const { failed } = await applyPlan(plan, exec, log);
  if (failed.length) throw new Error(failed.map((f) => `${f.name}: ${f.error}`).join('; '));
};

export const down = async ({ query, exec, log }) => {
  for (const ix of INDEXES) {
    const exists = await query('SELECT 1 AS x FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ? LIMIT 1', [ix.table, ix.name]);
    if (exists.length) { await exec(`ALTER TABLE \`${ix.table}\` DROP INDEX \`${ix.name}\``); log(`dropped ${ix.table}.${ix.name}`); }
  }
};
