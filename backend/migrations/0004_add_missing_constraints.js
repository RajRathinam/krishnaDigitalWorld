// 0004 - DB-005 / LOG-026: unique carts(user_id), unique reviews(product_id, user_id), unique claim bill numbers, missing foreign keys.
// Constraints whose data is clean are added; if some old rows block a constraint the migration reports them and stays PENDING
// (clean the rows, run `npm run migrate` again - what is already added is skipped).
import { planConstraints, applyPlan } from '../scripts/db005_add_constraints.js';
export const description = 'unique and foreign-key constraints (DB-005)';

export const up = async ({ query, exec, log }) => {
  const plan = await planConstraints((sql, params) => query(sql, params));
  const { failed } = await applyPlan(plan, exec, log);
  const blocked = plan.filter((p) => p.state === 'blocked');
  if (failed.length || blocked.length) {
    const why = [
      ...blocked.map((p) => `${p.target.id}: ${p.problems.count} ${p.problems.what} (for example ${JSON.stringify(p.problems.sample[0])})`),
      ...failed.map((f) => `${f.id}: ${f.error}`),
    ];
    throw new Error('not every constraint could be added - clean these rows first, then run the migration again:\n   ' + why.join('\n   '));
  }
};
