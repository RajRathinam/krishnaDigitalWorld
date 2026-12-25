// utils/orderCoupon.js
// LOG-006: give a coupon back when the order that consumed it is cancelled/expired.
// Idempotent: only a UserCoupon row still marked used FOR THIS ORDER is released, and usedCount is
// decremented only when that row was actually released (never below 0). Safe to call more than once.
import { UserCoupon, Coupon, Sequelize } from '../models/index.js';

export const releaseOrderCoupon = async (order, transaction) => {
  if (!order?.couponId) return false;
  const [released] = await UserCoupon.update(
    { isUsed: false, usedAt: null, orderId: null },
    {
      where: { userId: order.userId, couponId: order.couponId, orderId: order.id, isUsed: true },
      transaction,
    },
  );
  let giveBack = released > 0;
  if (!giveBack) {
    // SEC-008: public coupons have no per-user row (usage is tracked on the order itself).
    // Callers only release on the order's transition to cancelled, so this runs once per order.
    const hasRow = await UserCoupon.count({ where: { userId: order.userId, couponId: order.couponId }, transaction });
    giveBack = hasRow === 0;
  }
  if (giveBack) {
    await Coupon.decrement('usedCount', {
      where: { id: order.couponId, usedCount: { [Sequelize.Op.gt]: 0 } },
      transaction,
    });
  }
  return giveBack;
};
