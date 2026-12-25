// 0002 - DB-001: orders.user_id, reviews.user_id and user_coupons.user_id become ON DELETE RESTRICT (a user delete can no longer delete orders).
import { inspectForeignKeys, planChanges, applyPlan } from '../scripts/db001_restrict_user_fks.js';
export const description = 'user foreign keys: ON DELETE RESTRICT (DB-001)';

export const up = async ({ query, exec, log }) => {
  const rows = (sql, params = []) => query(sql, params);
  const plan = planChanges(await inspectForeignKeys(rows));
  const results = await applyPlan(plan, { exec, query: rows, log });
  log(JSON.stringify(results));
};
