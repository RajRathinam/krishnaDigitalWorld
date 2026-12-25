// 0003 - DB-002: drop duplicate indexes (the "_2" copies repeated sync runs created).
import { readIndexRows, buildIndexes, planDrops, applyPlan } from '../scripts/db002_drop_duplicate_indexes.js';
export const description = 'drop duplicate indexes (DB-002)';

export const up = async ({ query, exec, log }) => {
  const plan = planDrops(buildIndexes(await readIndexRows((sql) => query(sql))));
  if (plan.length === 0) { log('no duplicate indexes'); return; }
  const { failed } = await applyPlan(plan, exec, log);
  if (failed.length) throw new Error(`${failed.length} index(es) could not be dropped: ${failed.map((f) => `${f.table}.${f.drop}: ${f.error}`).join('; ')}`);
};
