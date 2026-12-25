// utils/orderStock.js
// LOG-001: decide whether an order's stock was actually deducted, so cancellation only restores real deductions.
//
// - Orders created by POST /api/orders (COD path, no merchantOrderId) deduct stock at creation.
// - Orders created by POST /api/payments/initiate (online, has merchantOrderId) deduct stock only when the
//   payment is confirmed (paymentStatus becomes 'paid'; 'refunded' implies it was paid before).
//
// IMPORTANT: call this BEFORE changing paymentStatus during a cancellation.
export const wasStockDeducted = (order) => {
  if (!order) return false;
  if (!order.merchantOrderId) return true;
  return ['paid', 'refunded'].includes(order.paymentStatus);
};

// Always return order items as an array (orderItems may be stored as a JSON string)
export const parseOrderItems = (raw) => {
  let items = raw;
  for (let i = 0; i < 2 && typeof items === 'string'; i++) {
    try { items = JSON.parse(items); } catch { return []; }
  }
  return Array.isArray(items) ? items : [];
};
