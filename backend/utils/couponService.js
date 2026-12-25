// utils/couponService.js
// SEC-008: one coupon implementation for POST /api/coupons/validate, COD createOrder and PhonePe initiate.
//
// Who may use a coupon:
//   - coupon.userIds set (number or array)  → only those users
//   - otherwise, coupon has UserCoupon rows  → only users it was assigned to (welcome, birthday, broadcast, assigned)
//   - otherwise                               → public
// Usage rows are no longer created for public coupons (single-use for those is checked from the customer's own
// non-cancelled orders), so user_coupons only ever holds real assignments and the rule above stays reliable.
// reserveCoupon() locks the coupon row (usage-limit race) and marks the user's assignment used.
import { Coupon, UserCoupon, Order, Sequelize } from '../models/index.js';

const { Op } = Sequelize;

export class CouponError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'CouponError';
    this.status = status;
  }
}

export const parseCouponUserIds = (raw) => {
  let v = raw;
  for (let i = 0; i < 2 && typeof v === 'string'; i++) {
    try { v = JSON.parse(v); } catch { break; }
  }
  if (v === null || v === undefined || v === '') return [];
  if (Array.isArray(v)) return v.map(Number).filter(Number.isInteger);
  const n = Number(v);
  return Number.isInteger(n) ? [n] : [];
};

const round2 = (n) => Math.round(n * 100) / 100;

const evaluate = async (userId, code, subtotal, transaction, lock) => {
  // LOG-009: when reserving, every check below is a LOCKING read. A plain read inside a REPEATABLE READ transaction can use an
  // older snapshot and miss a parallel order that committed after this transaction started; FOR UPDATE reads the latest data
  // (and, because the coupon row is locked first, parallel checkouts of the same coupon queue up one after the other).
  const forUpdate = lock && transaction ? { lock: transaction.LOCK.UPDATE } : {};
  const c = String(code || '').trim();
  if (!c) throw new CouponError('Coupon code is required');
  const now = new Date();

  const coupon = await Coupon.findOne({
    where: { code: c, isActive: true, validFrom: { [Op.lte]: now }, validUntil: { [Op.gte]: now } },
    transaction,
    ...forUpdate,
  });
  if (!coupon) throw new CouponError('Invalid or expired coupon', 404);

  if (coupon.usageLimit && Number(coupon.usedCount) >= Number(coupon.usageLimit)) {
    throw new CouponError('Coupon usage limit reached');
  }

  // ── Ownership / assignment ────────────────────────────────────────────────
  const userCoupon = await UserCoupon.findOne({ where: { userId, couponId: coupon.id }, transaction, ...forUpdate });
  const allowedUsers = parseCouponUserIds(coupon.userIds);
  if (allowedUsers.length > 0) {
    if (!allowedUsers.includes(Number(userId))) throw new CouponError('This coupon is not available for your account', 403);
  } else if (!userCoupon) {
    const assignments = await UserCoupon.count({ where: { couponId: coupon.id }, transaction }); // assignments are not created by checkouts, so a snapshot read is fine
    if (assignments > 0) throw new CouponError('This coupon is not available for your account', 403);
  }

  // ── Single use per customer ───────────────────────────────────────────────
  if (coupon.isSingleUse) {
    if (userCoupon?.isUsed) throw new CouponError('You have already used this coupon');
    if (!userCoupon) {
      // locking read (not count()): sees an order of the same customer that a parallel checkout committed a moment ago
      const usedOrder = await Order.findOne({
        attributes: ['id'],
        where: { userId, couponId: coupon.id, orderStatus: { [Op.ne]: 'cancelled' } },
        transaction,
        ...forUpdate,
      });
      if (usedOrder) throw new CouponError('You have already used this coupon');
    }
  }

  // ── Minimum order and discount ────────────────────────────────────────────
  const sub = Number(subtotal) || 0;
  if (coupon.minOrderAmount && sub < Number(coupon.minOrderAmount)) {
    throw new CouponError(`Minimum order amount of ${Number(coupon.minOrderAmount)} required for this coupon`);
  }

  const maxDiscount = Number(userCoupon?.maxAmount) || Number(coupon.maxDiscount) || null; // UserCoupon.maxAmount wins
  let discount = coupon.discountType === 'percentage'
    ? (sub * Number(coupon.discountValue)) / 100
    : Number(coupon.discountValue) || 0;
  if (coupon.discountType === 'percentage' && maxDiscount && discount > maxDiscount) discount = maxDiscount;
  discount = round2(Math.max(0, Math.min(discount, sub)));

  return { coupon, userCoupon, discount, maxDiscount, isCapped: !!maxDiscount && discount >= maxDiscount };
};

/** Check only (no lock, no changes) — used by POST /api/coupons/validate. */
export const validateCoupon = (userId, code, subtotal) => evaluate(userId, code, subtotal, null, false);

/** Check under a coupon row lock and reserve it for an order being created in `transaction`. */
export const reserveCoupon = async (userId, code, subtotal, transaction) => {
  if (!transaction) throw new Error('reserveCoupon requires a transaction');
  const result = await evaluate(userId, code, subtotal, transaction, true);
  if (result.userCoupon) {
    await result.userCoupon.update({ isUsed: true, usedAt: new Date(), orderId: null }, { transaction });
  }
  await result.coupon.increment('usedCount', { transaction });
  return result;
};
