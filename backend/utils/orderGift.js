/**
 * LOG-021: a cancelled order does not keep its gift. Spread this into the update that cancels an order
 * (instance.update({ orderStatus: 'cancelled', ...GIFT_REVOKED })); model hooks cannot be used for this because
 * Sequelize only saves the fields passed to update().
 */
export const GIFT_REVOKED = Object.freeze({ giftStatus: 'lost', giftId: null });

/** Can the customer draw the order gift now? Not for cancelled orders, and not for online orders that are not paid yet. */
export const canScanOrderGift = (order) => {
  if (!order) return { ok: false, message: 'Order not found' };
  if (order.orderStatus === 'cancelled') return { ok: false, code: 'ORDER_CANCELLED', message: 'This order was cancelled, so no gift can be claimed for it.' };
  if (order.paymentMethod && order.paymentMethod !== 'cod' && order.paymentStatus !== 'paid') {
    return { ok: false, code: 'PAYMENT_NOT_COMPLETED', message: 'The gift can be claimed after the payment for this order is confirmed.' };
  }
  return { ok: true };
};
