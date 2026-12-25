// services/orderExpiryJob.js
// LOG-006: every 10 minutes, look at online (PhonePe) orders that are still unpaid after 30 minutes and
// bring them in line with PhonePe:
//   COMPLETED → settled as paid (callback was missed)
//   FAILED    → cancelled, coupon released
//   PENDING   → left alone, cancelled once older than 2 hours
//   PhonePe status unavailable → left alone, cancelled once older than 7 days
// Payment page never opened (initiation failed) → cancelled.
// Safe with several server processes: every change happens under a row lock with a status re-check.
// Disable with ORDER_EXPIRY_JOB_ENABLED=false in .env.
import { runExclusive } from '../utils/dbLock.js';
import { findUnpaidOnlineOrders, reconcileUnpaidOnlineOrder, cancelUnpaidOnlineOrder } from '../controllers/paymentController.js';

const EXPIRE_AFTER_MS     = 30 * 60 * 1000;
const PENDING_HARD_MS     = 2 * 60 * 60 * 1000;
const UNKNOWN_HARD_MS     = 7 * 24 * 60 * 60 * 1000;
const INTERVAL_MS         = 10 * 60 * 1000;
const BATCH_SIZE          = 50;

export const runOrderExpiryOnce = async () => {
  const orders = await findUnpaidOnlineOrders({ olderThanMs: EXPIRE_AFTER_MS, limit: BATCH_SIZE });
  const counts = { checked: orders.length };
  for (const order of orders) {
    const age = Date.now() - new Date(order.created_at ?? order.createdAt).getTime();
    let outcome;
    try {
      outcome = await reconcileUnpaidOnlineOrder(order, {
        reason: 'unpaid for over 30 minutes',
        cancelIfPending: age > PENDING_HARD_MS,
      });
      if (outcome === 'unknown' && age > UNKNOWN_HARD_MS) {
        outcome = (await cancelUnpaidOnlineOrder(order.id, { reason: 'unpaid for over 7 days; PhonePe status unavailable' }))
          ? 'cancelled' : 'unchanged';
      }
    } catch (err) {
      console.error(`❌ order-expiry: order ${order.id} failed:`, err.message);
      outcome = 'error';
    }
    counts[outcome] = (counts[outcome] || 0) + 1;
  }
  return counts;
};

let timer = null;
let running = false;

export const startOrderExpiryJob = () => {
  if (process.env.ORDER_EXPIRY_JOB_ENABLED === 'false') {
    console.log('⏸️  Unpaid-order expiry job disabled (ORDER_EXPIRY_JOB_ENABLED=false)');
    return;
  }
  if (timer) return;

  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const run = await runExclusive('job:order-expiry', runOrderExpiryOnce); // PERF-011: one instance at a time
      if (!run.ran) return;
      const result = run.value;
      if (result.checked > 0) console.log('🧹 Unpaid-order expiry:', JSON.stringify(result));
    } catch (err) {
      console.error('❌ Unpaid-order expiry job error:', err.message);
    } finally {
      running = false;
    }
  };

  setTimeout(tick, 60 * 1000).unref?.();
  timer = setInterval(tick, INTERVAL_MS);
  timer.unref?.();
  console.log('🧹 Unpaid-order expiry job started (every 10 min, orders unpaid > 30 min)');
};
