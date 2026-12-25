// controllers/paymentController.js
import { GIFT_REVOKED } from '../utils/orderGift.js';
import { sanitizeShippingAddress } from '../utils/shippingAddress.js';
// PhonePe PG v2 — SDK-only implementation
// Works on localhost (polling-based) and deployed (callback + polling).
//
// 🔐 Security: amount is ALWAYS calculated server-side from DB.
//              Frontend amount values are NEVER trusted.
// ─────────────────────────────────────────────────────────────────────────────

import {
  initiatePayment,
  checkPaymentStatus,
  initiateRefund,
  getRefundStatus,
  verifyCallbackSignature,
  isWebhookConfigured,
  ORDER_CALLBACK_TYPES,
  checkPhonePeConfig,
} from '../services/phonePeService.js';
import { Order, Cart, Product, User, Coupon, UserCoupon, sequelize, Sequelize, Gift, ShopInfo } from '../models/index.js';
import { releaseOrderCoupon } from '../utils/orderCoupon.js';
import { reserveCoupon, CouponError } from '../utils/couponService.js';
import { deductStock, StockError } from '../utils/stockService.js';
import {
  parseCartItems, filterValidCartItems, shippingCostFor, loadProductsById, buildOrderItems,
  computeFinalAmount, assignOrderGift, orderingDisabled
} from '../utils/orderBuilder.js';
import crypto from 'crypto';
import { generateOrderNumber } from '../utils/helpers.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let cachedLogoBase64 = null;
try {
  const logoPath = path.join(__dirname, '..', 'uploads', 'sk.png');
  const logoBuffer = fs.readFileSync(logoPath);
  cachedLogoBase64 = `data:image/png;base64,${logoBuffer.toString('base64')}`;
} catch (e) {
  console.error('Could not load logo for redirect screen:', e.message);
}

const { FRONTEND_URL, APP_URL, NODE_ENV } = process.env;

// Prevent duplicate concurrent processing of the same order
const pendingVerifications = new Set();

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

// (LOG-002: stock parsing / deduction moved to utils/stockService.js)

/**
 * LOG-003: single, race-safe settlement of a PhonePe payment that the Status API reported COMPLETED.
 * Used by BOTH the webhook callback and the customer's status poll.
 *  - Locks the order row (SELECT ... FOR UPDATE) so concurrent callers are serialised, even across processes.
 *  - Re-checks paymentStatus AFTER taking the lock → stock/cart/gift are processed exactly once.
 *  - Verifies the paid amount against the order total (previously only the callback path did this).
 *  - Never revives a cancelled order: it records the payment and flags it for refund instead.
 * Returns { result: 'settled' | 'already_paid' | 'amount_mismatch' | 'paid_after_cancel' | 'not_found', order }
 */
export const settlePaidOrder = async (orderId, statusResponse) => {
  const t = await sequelize.transaction();
  try {
    const order = await Order.findByPk(orderId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!order) {
      await t.rollback();
      return { result: 'not_found', order: null };
    }

    if (order.paymentStatus === 'paid' || order.paymentStatus === 'refunded') {
      await t.rollback();
      return { result: 'already_paid', order };
    }

    const expectedPaise = Math.round(parseFloat(order.finalAmount) * 100);
    const confirmedAmount = statusResponse?.amount;
    if (confirmedAmount != null && Number(confirmedAmount) !== expectedPaise) {
      console.error(`🚨 AMOUNT MISMATCH! order=${order.id} expected=${expectedPaise} got=${confirmedAmount}`);
      await order.update(
        { phonePeResponse: JSON.stringify({ ...statusResponse, ALERT: 'AMOUNT_MISMATCH' }) },
        { transaction: t },
      );
      await t.commit();
      return { result: 'amount_mismatch', order };
    }

    const txnId = statusResponse?.paymentDetails?.[0]?.transactionId || null;

    if (order.orderStatus === 'cancelled') {
      // Payment arrived after the order was cancelled: record it, keep the order cancelled, flag for refund.
      console.error(`🚨 Payment received for CANCELLED order ${order.id} — refund required`);
      await order.update(
        {
          paymentStatus:        'paid',
          phonePeTransactionId: txnId,
          phonePeResponse:      JSON.stringify({ ...statusResponse, ALERT: 'PAID_AFTER_CANCEL_REFUND_REQUIRED' }),
        },
        { transaction: t },
      );
      await t.commit();
      return { result: 'paid_after_cancel', order };
    }

    // LOG-002: locked, validated deduction. If stock ran out while the customer was paying, do NOT oversell:
    // record the payment, cancel the order, release the coupon and flag it for refund (admin Refund panel).
    try {
      await deductStock(order.orderItems, t);
    } catch (stockErr) {
      if (!(stockErr instanceof StockError)) throw stockErr;
      console.error(`🚨 Paid order ${order.id} cannot be fulfilled (${stockErr.message}) — cancelled, refund required`);
      await order.update(
        {
          paymentStatus:        'paid',
          orderStatus:          'cancelled',
          ...GIFT_REVOKED, // LOG-021
          phonePeTransactionId: txnId,
          phonePeResponse:      JSON.stringify({ ...statusResponse, ALERT: 'OUT_OF_STOCK_REFUND_REQUIRED', stockError: stockErr.message }),
        },
        { transaction: t },
      );
      await releaseOrderCoupon(order, t);
      await t.commit();
      return { result: 'paid_out_of_stock', order, message: stockErr.message };
    }

    const cart = await Cart.findOne({ where: { userId: order.userId }, transaction: t });
    if (cart) await cart.update({ items: [], totalAmount: 0 }, { transaction: t });

    let giftUpdate = {};
    if (!order.giftScanned) {
      giftUpdate = await assignOrderGift({ finalAmount: order.finalAmount, shopInfo: null, transaction: t });
    }

    await order.update(
      {
        ...giftUpdate,
        paymentStatus:        'paid',
        orderStatus:          'processing',
        phonePeTransactionId: txnId,
        phonePeResponse:      JSON.stringify(statusResponse),
      },
      { transaction: t },
    );

    await t.commit();
    return { result: 'settled', order };
  } catch (err) {
    await t.rollback();
    throw err;
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// LOG-006: unpaid online orders (abandoned / failed / superseded) are cancelled and their coupon released.
// ─────────────────────────────────────────────────────────────────────────────
// A payment start younger than this is treated as "in progress" (double-click protection)
const RECENT_ATTEMPT_MS = 20 * 1000;

const UNPAID_ONLINE_WHERE = {
  merchantOrderId: { [Sequelize.Op.ne]: null },
  orderStatus:     'pending',
  paymentStatus:   { [Sequelize.Op.in]: ['pending', 'failed'] },
};

/**
 * Cancel an unpaid online order under a row lock and give its coupon back.
 * No-op (returns false) if the order is paid, not an online order, or no longer 'pending'.
 * Stock is untouched: online orders only deduct stock when paid (see LOG-001).
 */
export const cancelUnpaidOnlineOrder = async (orderId, { reason = 'unpaid', statusResponse = null } = {}) => {
  const t = await sequelize.transaction();
  try {
    const order = await Order.findByPk(orderId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!order || !order.merchantOrderId || order.paymentStatus === 'paid' || order.orderStatus !== 'pending') {
      await t.rollback();
      return false;
    }
    const update = {
      orderStatus:   'cancelled',
      ...GIFT_REVOKED, // LOG-021
      paymentStatus: 'failed',
      notes:         `${order.notes ? order.notes + ' ' : ''}[auto-cancelled: ${reason}]`.slice(0, 1000),
    };
    if (statusResponse) update.phonePeResponse = JSON.stringify(statusResponse);
    await order.update(update, { transaction: t });
    await releaseOrderCoupon(order, t);
    await t.commit();
    console.log(`🧹 Unpaid online order ${order.id} (${order.merchantOrderId}) cancelled — ${reason}`);
    return true;
  } catch (err) {
    await t.rollback();
    throw err;
  }
};

// true when the PhonePe pay call never succeeded for this order (no redirect URL was ever given to the customer)
const neverReachedPhonePe = (order) => {
  if (!order.phonePeResponse) return true;
  try {
    const r = typeof order.phonePeResponse === 'string' ? JSON.parse(order.phonePeResponse) : order.phonePeResponse;
    return !!(r && r.error);
  } catch { return false; }
};

/**
 * Bring one unpaid online order in line with PhonePe.
 *  COMPLETED → settled as paid; FAILED → cancelled + coupon released;
 *  PENDING   → cancelled only if cancelIfPending (customer started a new payment / very old order).
 * Returns 'paid' | 'cancelled' | 'pending' | 'unknown' | 'unchanged' | other settle results.
 */
export const reconcileUnpaidOnlineOrder = async (order, { reason, cancelIfPending = false } = {}) => {
  const ageMs = Date.now() - new Date(order.created_at ?? order.createdAt).getTime();
  if (neverReachedPhonePe(order) && ageMs > 2 * 60 * 1000) {
    return (await cancelUnpaidOnlineOrder(order.id, { reason: `${reason}; payment page never opened` })) ? 'cancelled' : 'unchanged';
  }

  let status;
  try {
    status = await checkPaymentStatus(order.merchantOrderId);
  } catch (err) {
    console.warn(`⚠️  reconcile ${order.merchantOrderId}: PhonePe status unavailable (${err.message})`);
    return 'unknown';
  }

  if (status.state === 'COMPLETED') {
    const { result } = await settlePaidOrder(order.id, status);
    return result === 'settled' || result === 'already_paid' ? 'paid' : result;
  }
  if (status.state === 'FAILED' || cancelIfPending) {
    const why = status.state === 'FAILED' ? `${reason}; PhonePe state FAILED` : `${reason}; PhonePe state ${status.state}`;
    return (await cancelUnpaidOnlineOrder(order.id, { reason: why, statusResponse: status })) ? 'cancelled' : 'unchanged';
  }
  return 'pending';
};

/**
 * Find unpaid online orders (optionally for one user / older than a cutoff).
 */
export const findUnpaidOnlineOrders = ({ userId, olderThanMs = 0, limit = 50 } = {}) => {
  const where = { ...UNPAID_ONLINE_WHERE };
  if (userId) where.userId = userId;
  if (olderThanMs > 0) where.created_at = { [Sequelize.Op.lt]: new Date(Date.now() - olderThanMs) };
  return Order.findAll({ where, order: [['created_at', 'ASC']], limit });
};

// ─────────────────────────────────────────────────────────────────────────────
// LOG-022: refund records, kept in order.phonePeResponse.refunds (no schema change).
// Each: { merchantRefundId, amountPaise, state, refundId?, reason, by, at, error? }
// A refund that is not COMPLETED or FAILED reserves its amount, so concurrent requests cannot over-refund.
// paymentStatus becomes 'refunded' only once COMPLETED refunds cover the full order amount.
// ─────────────────────────────────────────────────────────────────────────────
const REFUNDABLE_ORDER_STATUSES = ['cancelled', 'delivered'];

const parseJsonObject = (raw) => {
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return { ...raw };
  try {
    const p = JSON.parse(raw);
    return p && typeof p === 'object' && !Array.isArray(p) ? p : {};
  } catch { return {}; }
};

const refundSummary = (order) => {
  const data = parseJsonObject(order.phonePeResponse);
  const refunds = Array.isArray(data.refunds) ? data.refunds : [];
  const totalPaise = Math.round(parseFloat(order.finalAmount || 0) * 100);
  const sum = (pred) => refunds.filter(pred).reduce((s, r) => s + (Number(r.amountPaise) || 0), 0);
  const completedPaise  = sum((r) => r.state === 'COMPLETED');
  const inProgressPaise = sum((r) => r.state !== 'COMPLETED' && r.state !== 'FAILED');
  return {
    refunds,
    totalPaise,
    completedPaise,
    inProgressPaise,
    refundablePaise: Math.max(0, totalPaise - completedPaise - inProgressPaise),
  };
};

const toRupeeSummary = (s) => ({
  orderAmount: s.totalPaise / 100,
  refunded:    s.completedPaise / 100,
  inProgress:  s.inProgressPaise / 100,
  refundable:  s.refundablePaise / 100,
  refunds:     s.refunds.map((r) => ({ ...r, amount: (Number(r.amountPaise) || 0) / 100 })),
});

const writeRefunds = async (order, refunds, transaction) => {
  const data = parseJsonObject(order.phonePeResponse);
  data.refunds = refunds;
  const totalPaise = Math.round(parseFloat(order.finalAmount || 0) * 100);
  const completed = refunds.filter((r) => r.state === 'COMPLETED').reduce((s, r) => s + (Number(r.amountPaise) || 0), 0);
  const update = { phonePeResponse: JSON.stringify(data) };
  if (totalPaise > 0 && completed >= totalPaise && order.paymentStatus === 'paid') update.paymentStatus = 'refunded';
  await order.update(update, { transaction });
};

/** Update one refund record under a row lock. Returns { order, summary } (record unchanged if not found). */
const updateRefundRecord = async (orderId, merchantRefundId, patch) => {
  const t = await sequelize.transaction();
  try {
    const order = await Order.findByPk(orderId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!order) { await t.rollback(); return { order: null, summary: null }; }
    const { refunds } = refundSummary(order);
    const rec = refunds.find((r) => r.merchantRefundId === merchantRefundId);
    if (rec) {
      // a final state is never moved back to an unfinished one
      const final = rec.state === 'COMPLETED' || rec.state === 'FAILED';
      if (!(final && patch.state && patch.state !== rec.state && !['COMPLETED', 'FAILED'].includes(patch.state))) {
        Object.assign(rec, patch, { updatedAt: new Date().toISOString() });
      }
      await writeRefunds(order, refunds, t);
    }
    await t.commit();
    return { order, summary: refundSummary(order) };
  } catch (err) {
    await t.rollback();
    throw err;
  }
};

/** PhonePe refund webhook: re-verify with the Refund Status API, then update the record. */
const handleRefundCallback = async (payload) => {
  const merchantOrderId  = payload?.originalMerchantOrderId || payload?.merchantOrderId;
  const merchantRefundId = payload?.merchantRefundId;
  if (!merchantOrderId || !merchantRefundId) return 'ignored';
  const order = await Order.findOne({ where: { merchantOrderId }, attributes: ['id'] });
  if (!order) return 'order_not_found';
  const st = await getRefundStatus(merchantRefundId);
  if (!st?.state) return 'no_state';
  await updateRefundRecord(order.id, merchantRefundId, { state: String(st.state).toUpperCase() });
  return String(st.state).toUpperCase();
};

/**
 * Build the callback URL.
 *
 * Rules:
 *  - If PHONEPE_CALLBACK_URL is set in .env → use it (allows localhost dev to
 *    point at a deployed backend).
 *  - Else if APP_URL is public (not localhost) → derive from APP_URL.
 *  - Else → return null (no callback; rely on frontend status-polling instead).
 */
const buildCallbackUrl = () => {
  // Explicit override wins
  if (process.env.PHONEPE_CALLBACK_URL) {
    return process.env.PHONEPE_CALLBACK_URL.replace(/\/$/, '') + '/api/payments/callback';
  }

  // APP_URL must be a public host for PhonePe to reach it
  if (APP_URL) {
    try {
      const { hostname } = new URL(APP_URL);
      const isLocal =
        hostname === 'localhost' ||
        hostname.startsWith('127.') ||
        hostname.startsWith('192.168.') ||
        hostname.startsWith('10.');

      if (!isLocal) {
        return `${APP_URL.replace(/\/$/, '')}/api/payments/callback`;
      }
    } catch { /* invalid URL */ }
  }

  console.warn(
    '⚠️  No public callback URL available. ' +
    'Payment status will be verified via frontend polling only. ' +
    'Set PHONEPE_CALLBACK_URL in .env to point at a public server.'
  );
  return null;
};

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/payments/check-config
// ─────────────────────────────────────────────────────────────────────────────
export const checkPhonePeConfigHandler = async (req, res) => {
  try {
    const config      = await checkPhonePeConfig();
    const callbackUrl = buildCallbackUrl();

    return res.status(200).json({
      success: true,
      config,
      callbackUrl: callbackUrl || '(none — polling mode)',
      env: {
        APP_URL:               APP_URL        || '(not set)',
        FRONTEND_URL:          FRONTEND_URL   || '(not set)',
        PHONEPE_CALLBACK_URL:  process.env.PHONEPE_CALLBACK_URL || '(not set)',
        NODE_ENV:              NODE_ENV       || '(not set)',
      },
    });
  } catch (err) {
    console.error('Payment test handler error:', err.message);
    return res.status(500).json({ success: false, message: 'Server error' }); // SEC-015
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/payments/initiate
// Auth: customer
// ─────────────────────────────────────────────────────────────────────────────
export const initiatePaymentHandler = async (req, res) => {
  // ── 0. LOG-006: before a new attempt, settle or cancel this customer's earlier unpaid online orders ──
  //    (outside the main transaction: it calls PhonePe). Orders younger than RECENT_ATTEMPT_MS are left
  //    alone here and treated as a double-click below.
  try {
    const previous = await findUnpaidOnlineOrders({ userId: req.user.id, olderThanMs: RECENT_ATTEMPT_MS, limit: 10 });
    for (const prev of previous) {
      const outcome = await reconcileUnpaidOnlineOrder(prev, { reason: 'superseded by a new payment attempt', cancelIfPending: true });
      if (outcome === 'paid') {
        return res.status(409).json({
          success: false,
          message: `Your earlier payment for order ${prev.orderNumber} was successful. No new payment is needed.`,
          data: { orderId: prev.id, orderNumber: prev.orderNumber, merchantOrderId: prev.merchantOrderId, alreadyPaid: true },
        });
      }
    }
  } catch (reconcileErr) {
    console.error('⚠️  Could not reconcile earlier unpaid orders (continuing):', reconcileErr.message);
  }

  const transaction = await sequelize.transaction();
  let committed = false;

  try {
    const { shippingAddress, billingAddress, notes, deliveryType, couponCode, device } = req.body;

    // ── Validate shipping address ────────────────────────────────────────────
    // LOG-012: delivery area, lengths and phone are checked on the server, only known fields are stored
    const cleanShipping = sanitizeShippingAddress(shippingAddress, { fallbackPhone: req.user.phone });
    if (!cleanShipping.ok) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        ...(cleanShipping.code ? { code: cleanShipping.code } : {}),
        message: cleanShipping.message
      });
    }
    const cleanBilling = billingAddress ? sanitizeShippingAddress(billingAddress, { fallbackPhone: req.user.phone, requireServiceable: false }) : null;

    // SEC-005: the app return link must be the app's own payment-return deep link
    if (req.body.returnUrl != null && req.body.returnUrl !== '' && !isAllowedAppReturnUrl(req.body.returnUrl)) {
      await transaction.rollback();
      return res.status(400).json({ success: false, message: 'Invalid return link' });
    }

    // ── Check if delivery partners / ordering is enabled ──────────────────────
    const shopInfo = await ShopInfo.findOne({ where: { isActive: true }, transaction });
    if (orderingDisabled(shopInfo)) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: 'Delivery partners are not available now. Please try again later.'
      });
    }

    // ── 0b. LOG-006: one payment start at a time per customer (row lock on the user) ──
    await User.findByPk(req.user.id, { attributes: ['id'], transaction, lock: transaction.LOCK.UPDATE });
    const inFlight = await Order.findOne({
      where: {
        ...UNPAID_ONLINE_WHERE,
        userId:    req.user.id,
        created_at: { [Sequelize.Op.gte]: new Date(Date.now() - RECENT_ATTEMPT_MS) },
      },
      transaction,
    });
    if (inFlight) {
      await transaction.rollback();
      return res.status(409).json({
        success: false,
        message: 'A payment is already being started for your cart. Please wait a few seconds and try again.',
      });
    }

    // ── 1. Load cart ─────────────────────────────────────────────────────────
    const cart = await Cart.findOne({ where: { userId: req.user.id }, transaction });
    if (!cart?.items?.length) {
      await transaction.rollback();
      return res.status(400).json({ success: false, message: 'Cart is empty' });
    }

    const validItems = filterValidCartItems(parseCartItems(cart.items));

    if (!validItems.length) {
      await transaction.rollback();
      return res.status(400).json({ success: false, message: 'Cart contains no valid items' });
    }

    // ── 2. Build order items & calculate server-side total (TECH-004: shared with createOrder) ─────
    const shippingCost = shippingCostFor(deliveryType);
    const built = buildOrderItems(validItems, await loadProductsById(validItems, transaction));
    if (!built.ok) {
      await transaction.rollback();
      return res.status(built.status).json({ success: false, message: built.message });
    }
    const { orderItems, totalPrice } = built;

    // SEC-008: shared coupon service — ownership/assignment, usage limit, single use, min amount, row lock
    let discountAmount = 0;
    let couponId = null;

    if (couponCode) {
      try {
        const reserved = await reserveCoupon(req.user.id, couponCode, totalPrice, transaction);
        discountAmount = reserved.discount;
        couponId = reserved.coupon.id;
      } catch (couponErr) {
        if (!(couponErr instanceof CouponError)) throw couponErr;
        await transaction.rollback();
        return res.status(couponErr.status).json({ success: false, message: couponErr.message });
      }
    }

    const finalAmount   = computeFinalAmount({ totalPrice, shippingCost, discountAmount });
    const amountInPaise = Math.round(finalAmount * 100);

    // ── 2.5. Gift logic (shared with createOrder; shopInfo fetched earlier) ────────
    const { giftScanned, giftStatus, giftId } = await assignOrderGift({ finalAmount, shopInfo, transaction });

    // ── 3. Generate IDs & create order (status=pending) ──────────────────────
    const orderNumber    = generateOrderNumber();
    const merchantOrderId = `MO${Date.now()}${Math.floor(Math.random() * 1000)}`;

    const order = await Order.create(
      {
        orderNumber,
        merchantOrderId,
        userId:          req.user.id,
        orderItems,
        shippingAddress: cleanShipping.address,
        billingAddress:  cleanBilling && cleanBilling.ok ? cleanBilling.address : cleanShipping.address,
        paymentMethod:   'upi',
        paymentStatus:   'pending',
        orderStatus:     'pending',
        totalPrice,
        shippingCost,
        taxAmount:       0,
        discountAmount,
        finalAmount,
        couponId,
        notes:           notes || '',
        giftScanned,
        giftStatus,
        giftId
      },
      { transaction },
    );

    // Update UserCoupon with orderId if coupon was applied
    if (couponId) {
      await UserCoupon.update(
        { orderId: order.id, isUsed: true, usedAt: new Date() },
        {
          where: {
            userId: req.user.id,
            couponId,
            orderId: null
          },
          transaction
        }
      );
    }

    await transaction.commit();
    committed = true;

    // ── 4. Fetch user details ────────────────────────────────────────────────
    const user = await User.findByPk(req.user.id, {
      attributes: ['name', 'phone', 'email'],
    });

    // ── 5. Build URLs ────────────────────────────────────────────────────────
    //   redirectUrl  — browser-based, can be localhost ✅
    //   callbackUrl  — server-to-server from PhonePe, must be public ⚠️
    const backendBaseUrl = `${req.protocol}://${req.get('host')}`;
    const redirectUrl = req.body.returnUrl 
      ? `${backendBaseUrl}/api/payments/app-redirect?url=${encodeURIComponent(req.body.returnUrl + '?merchantOrderId=' + merchantOrderId)}`
      : `${FRONTEND_URL}/payment/return?merchantOrderId=${merchantOrderId}`;
    const callbackUrl = buildCallbackUrl();

    console.log('🔗 Payment URLs:', {
      redirectUrl,
      callbackUrl: callbackUrl || '(none — polling only)',
    });

    // ── 7. Call PhonePe SDK (Web Flow) ───────────────────────────────────────
    let phonePeResponse;
    try {
      phonePeResponse = await initiatePayment({
        merchantOrderId,
        amount:        amountInPaise,
        redirectUrl,
        callbackUrl,            // null is handled gracefully inside the service
        mobileNumber:  user?.phone,
        customerName:  user?.name,
        customerEmail: user?.email,
      });
    } catch (sdkErr) {
      // SDK call failed — do NOT fall back to a mock/localhost URL.
      // Surface the real error so the developer can fix the credentials.
      console.error('❌ PhonePe SDK call failed:', sdkErr.message);

      // Update order to record the failure
      await Order.update(
        { phonePeResponse: JSON.stringify({ error: sdkErr.message }) },
        { where: { id: order.id } },
      );
      // LOG-006: no payment page was opened → cancel now and give the coupon back
      try {
        await cancelUnpaidOnlineOrder(order.id, { reason: 'PhonePe payment initiation failed' });
      } catch (cancelErr) {
        console.error('⚠️  Could not cancel order after PhonePe failure:', cancelErr.message);
      }

      return res.status(502).json({
        success: false,
        message: 'PhonePe payment gateway error. Please try again.',
        // Expose detail in non-production so developers can debug
        detail: NODE_ENV !== 'production' ? sdkErr.message : undefined,
        data: {
          orderId:       order.id,
          orderNumber:   order.orderNumber,
          merchantOrderId,
        },
      });
    }

    // ── 8. Persist PhonePe response & return redirect URL ────────────────────
    await Order.update(
      {
        phonePeResponse:     JSON.stringify(phonePeResponse.rawResponse || phonePeResponse),
        phonePeTransactionId: phonePeResponse.orderId || null,
      },
      { where: { id: order.id } },
    );

    console.log(`✅ Payment initiated — redirecting to: ${phonePeResponse.redirectUrl}`);

    const responsePayload = {
      success: true,
      message: 'Payment initiated successfully',
      data: {
        orderId:         order.id,
        orderNumber:     order.orderNumber,
        merchantOrderId,
        amount:          finalAmount,
        redirectUrl:     phonePeResponse.redirectUrl,  // ← always the real PhonePe URL
        pollingMode:     !callbackUrl, // inform frontend that callback won't fire
      },
    };

    // Add sandbox test hints in non-production
    if (!phonePeResponse.rawResponse?.isProd && NODE_ENV !== 'production') {
      responsePayload.data.testInfo = {
        note:    'UAT / sandbox — use test credentials below',
        phone:   '9999999999',
        otp:     '789456',
        cards:   [{ number: '4111 1111 1111 1111', expiry: '12/30', cvv: '123' }],
      };
    }

    return res.status(200).json(responsePayload);

  } catch (err) {
    if (!committed) await transaction.rollback();
    console.error('❌ initiatePaymentHandler error:', err);

    return res.status(500).json({
      success: false,
      message: 'Payment initiation failed',
      detail:  NODE_ENV !== 'production' ? err.message : undefined,
    });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/payments/callback
// Auth: NONE — PhonePe server-to-server. Always signature-verified.
// ─────────────────────────────────────────────────────────────────────────────
export const handleCallback = async (req, res) => {
  // PhonePe retries on non-200, so processing errors still answer 200 (except auth/config problems)
  try {
    // ── 1. Verify webhook authorization (PhonePe PG v2, INT-001) ─────────────
    if (!isWebhookConfigured()) {
      console.error('❌ PhonePe callback received but PHONEPE_WEBHOOK_USERNAME / PHONEPE_WEBHOOK_PASSWORD are not set');
      return res.status(503).json({ success: false, message: 'Webhook not configured' });
    }

    if (!verifyCallbackSignature(req.headers['authorization'])) {
      console.warn('⚠️  PhonePe callback: invalid authorization');
      return res.status(401).json({ success: false, message: 'Invalid authorization' });
    }

    // ── 2. Extract IDs (PG v2 body: { type, payload: { merchantOrderId, state, ... } }) ──
    const callbackType = req.body?.type;
    if (callbackType && String(callbackType).startsWith('PG_REFUND_')) {
      // LOG-022: refund events update the refund record (re-verified with PhonePe)
      try {
        const result = await handleRefundCallback(req.body?.payload);
        console.log(`💰 Refund callback ${callbackType}: ${result}`);
      } catch (refundErr) {
        console.error('❌ Refund callback error:', refundErr.message);
      }
      return res.status(200).json({ success: true, message: 'Acknowledged' });
    }
    if (callbackType && !ORDER_CALLBACK_TYPES.has(String(callbackType))) {
      console.log(`ℹ️  PhonePe callback type ${callbackType} acknowledged (not an order event)`);
      return res.status(200).json({ success: true, message: 'Acknowledged' });
    }

    const merchantOrderId = req.body?.payload?.merchantOrderId || req.body?.merchantOrderId;
    if (!merchantOrderId) {
      return res.status(400).json({ success: false, message: 'Missing merchantOrderId' });
    }

    // ── 3. Find order ────────────────────────────────────────────────────────
    const order = await Order.findOne({ where: { merchantOrderId } });
    if (!order) {
      console.warn(`⚠️  Order not found: ${merchantOrderId}`);
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    // ── 4. Fast idempotency check (the authoritative check runs under a row lock in settlePaidOrder)
    if (order.paymentStatus === 'paid' || order.paymentStatus === 'refunded') {
      return res.status(200).json({ success: true, message: 'Already processed' });
    }

    // ── 5. Re-verify via PhonePe Status API (never trust callback payload alone)
    let statusResponse;
    try {
      statusResponse = await checkPaymentStatus(merchantOrderId);
    } catch (err) {
      console.error('❌ Status re-verify failed:', err.message);
      return res.status(200).json({ success: false, message: 'Status check failed' });
    }

    const { state } = statusResponse;
    console.log(`📋 Callback verified — merchantOrderId=${merchantOrderId} state=${state}`);

    // ── 6. COMPLETED → race-safe settlement (LOG-003) ───────────────────────
    if (state === 'COMPLETED') {
      const { result } = await settlePaidOrder(order.id, statusResponse);
      console.log(`✅ Callback settlement for ${merchantOrderId}: ${result}`);
      if (result === 'amount_mismatch') {
        return res.status(200).json({ success: false, message: 'Amount mismatch' });
      }
      return res.status(200).json({
        success: true,
        message: result === 'already_paid' ? 'Already processed' : 'Payment confirmed',
      });
    }

    // ── 7. FAILED → cancel the unpaid order and give the coupon back (LOG-006) ──
    if (state === 'FAILED' && await cancelUnpaidOnlineOrder(order.id, { reason: 'PhonePe callback: payment failed', statusResponse })) {
      console.log(`ℹ️  Order ${merchantOrderId} → FAILED (cancelled, coupon released)`);
      return res.status(200).json({ success: true, message: 'Payment FAILED' });
    }

    // ── 7b. other states — never overwrite an order that is already paid ────
    await Order.update(
      {
        paymentStatus:   state === 'FAILED' ? 'failed' : 'pending',
        phonePeResponse: JSON.stringify(statusResponse),
      },
      { where: { id: order.id, paymentStatus: { [Sequelize.Op.notIn]: ['paid', 'refunded'] } } },
    );

    console.log(`ℹ️  Order ${merchantOrderId} → ${state}`);
    return res.status(200).json({ success: true, message: `Payment ${state}` });

  } catch (err) {
    console.error('❌ handleCallback error:', err);
    return res.status(200).json({ success: false, message: 'Internal error' });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/payments/status/:merchantOrderId
// Auth: customer (owns the order)
// Called by PaymentReturn.jsx via polling — primary verification on localhost.
// ─────────────────────────────────────────────────────────────────────────────
export const checkStatusHandler = async (req, res) => {
  const { merchantOrderId } = req.params;
  const lockKey = `status_${merchantOrderId}`;

  try {
    if (pendingVerifications.has(lockKey)) {
      return res.status(200).json({ success: true, inProgress: true });
    }
    pendingVerifications.add(lockKey);

    // Ownership check — no need to join User
    const order = await Order.findOne({
      where: { merchantOrderId, userId: req.user.id },
    });

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    // Already confirmed in DB
    if (order.paymentStatus === 'paid' || order.paymentStatus === 'refunded') {
      return res.status(200).json({
        success: true,
        data: {
          status:        'COMPLETED',
          orderId:       order.id,
          orderNumber:   order.orderNumber,
          amount:        order.finalAmount || order.totalPrice,
          paymentStatus: order.paymentStatus,
        },
      });
    }

    // ── Query PhonePe ────────────────────────────────────────────────────────
    let statusResponse;
    try {
      statusResponse = await checkPaymentStatus(merchantOrderId);
    } catch (apiErr) {
      console.error('❌ PhonePe status API error (falling back to DB):', apiErr.message);
      // Graceful degradation: return DB state so frontend can decide
      return res.status(200).json({
        success: true,
        data: {
          status:        order.paymentStatus === 'paid' ? 'COMPLETED' : 'PENDING',
          orderId:       order.id,
          orderNumber:   order.orderNumber,
          amount:        order.finalAmount || order.totalPrice,
          paymentStatus: order.paymentStatus,
          fallback:      true,
        },
      });
    }

    const { state, paymentDetails } = statusResponse;

    // ── If COMPLETED but callback missed (e.g. localhost) → settle now (LOG-003: shared, row-locked) ──
    if (state === 'COMPLETED' && order.paymentStatus !== 'paid') {
      const base = {
        orderId:     order.id,
        orderNumber: order.orderNumber,
        amount:      order.finalAmount || order.totalPrice,
      };
      try {
        const { result } = await settlePaidOrder(order.id, statusResponse);
        console.log(`✅ Status-poll settlement for ${merchantOrderId}: ${result}`);

        if (result === 'settled' || result === 'already_paid') {
          return res.status(200).json({
            success: true,
            data: { ...base, status: 'COMPLETED', paymentStatus: 'paid' },
          });
        }
        if (result === 'amount_mismatch') {
          return res.status(200).json({
            success: true,
            message: 'Payment amount does not match this order. Please contact support.',
            data: { ...base, status: 'AMOUNT_MISMATCH', paymentStatus: order.paymentStatus },
          });
        }
        if (result === 'paid_after_cancel') {
          return res.status(200).json({
            success: true,
            message: 'This order was cancelled before the payment completed. The amount will be refunded.',
            data: { ...base, status: 'REFUND_REQUIRED', paymentStatus: 'paid', orderStatus: 'cancelled' },
          });
        }
        if (result === 'paid_out_of_stock') {
          return res.status(200).json({
            success: true,
            message: 'Sorry, an item in this order went out of stock while you were paying. The order was cancelled and the full amount will be refunded.',
            data: { ...base, status: 'REFUND_REQUIRED', paymentStatus: 'paid', orderStatus: 'cancelled' },
          });
        }
      } catch (innerErr) {
        console.error('❌ Failed to settle via status poll:', innerErr);
      }
      // Not settled in our DB (error) → tell the client it is still pending so it retries,
      // instead of reporting PhonePe's COMPLETED for an order that is not marked paid.
      return res.status(200).json({
        success: true,
        data: { ...base, status: 'PENDING', paymentStatus: order.paymentStatus },
      });
    }

    // ── FAILED → cancel the unpaid order and give the coupon back (LOG-006) ──
    if (state === 'FAILED' && order.paymentStatus !== 'paid') {
      try {
        if (await cancelUnpaidOnlineOrder(order.id, { reason: 'status poll: payment failed', statusResponse })) {
          order.paymentStatus = 'failed';
        }
      } catch (cancelErr) {
        console.error('⚠️  Could not cancel failed order:', cancelErr.message);
      }
    }

    return res.status(200).json({
      success: true,
      data: {
        status:        state,
        orderId:       order.id,
        orderNumber:   order.orderNumber,
        amount:        order.finalAmount || order.totalPrice,
        paymentStatus: order.paymentStatus,
      },
    });

  } catch (err) {
    console.error('❌ checkStatusHandler error:', err);
    return res.status(500).json({ success: false, message: 'Error checking payment status' });
  } finally {
    pendingVerifications.delete(lockKey);
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/payments/refund/:orderId
// Auth: admin
// ─────────────────────────────────────────────────────────────────────────────
export const initiateRefundHandler = async (req, res) => {
  // LOG-022: validated amount, row lock + amount reservation (no double refund), tracked refund state.
  const { orderId } = req.params;
  const { amount, reason } = req.body || {};
  const merchantRefundId = `REF${Date.now()}${Math.floor(Math.random() * 1000)}`;
  let record;
  let originalMerchantOrderId;

  // ── 1. Validate and reserve the amount under a row lock ───────────────────
  const t = await sequelize.transaction();
  try {
    const order = await Order.findByPk(orderId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!order) {
      await t.rollback();
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    if (!order.merchantOrderId) {
      await t.rollback();
      return res.status(400).json({ success: false, message: 'This order was not paid online through PhonePe. Refund it manually and update the payment status.' });
    }
    if (order.paymentStatus === 'refunded') {
      await t.rollback();
      return res.status(400).json({ success: false, message: 'This order is already fully refunded' });
    }
    if (order.paymentStatus !== 'paid') {
      await t.rollback();
      return res.status(400).json({ success: false, message: 'Order is not paid' });
    }
    if (!REFUNDABLE_ORDER_STATUSES.includes(order.orderStatus)) {
      await t.rollback();
      return res.status(400).json({ success: false, message: 'Cancel the order first (this restores stock), then refund it.' });
    }

    const summary = refundSummary(order);
    let amountPaise;
    if (amount === undefined || amount === null || amount === '') {
      amountPaise = summary.refundablePaise;
    } else {
      const n = Number(amount);
      if (!Number.isFinite(n) || n <= 0 || Math.round(n * 100) !== Math.round(n * 100 * 1000) / 1000) {
        await t.rollback();
        return res.status(400).json({ success: false, message: 'Refund amount must be a positive number with at most 2 decimals' });
      }
      amountPaise = Math.round(n * 100);
    }
    if (amountPaise <= 0) {
      await t.rollback();
      return res.status(409).json({
        success: false,
        message: summary.inProgressPaise > 0
          ? `Nothing left to refund — ₹${(summary.inProgressPaise / 100).toFixed(2)} is already being refunded`
          : 'Nothing left to refund',
        data: toRupeeSummary(summary),
      });
    }
    if (amountPaise > summary.refundablePaise) {
      await t.rollback();
      return res.status(400).json({
        success: false,
        message: `Refund amount exceeds the refundable balance of ₹${(summary.refundablePaise / 100).toFixed(2)}`,
        data: toRupeeSummary(summary),
      });
    }

    originalMerchantOrderId = order.merchantOrderId;
    record = {
      merchantRefundId,
      amountPaise,
      state:  'INITIATING',
      reason: String(reason || '').slice(0, 200),
      by:     req.user?.id || null,
      at:     new Date().toISOString(),
    };
    await writeRefunds(order, [...summary.refunds, record], t);
    await t.commit();
  } catch (err) {
    await t.rollback();
    console.error('❌ initiateRefundHandler error:', err);
    return res.status(500).json({ success: false, message: 'Refund failed', detail: NODE_ENV !== 'production' ? err.message : undefined });
  }

  // ── 2. Call PhonePe (outside the lock), then record the result ───────────
  try {
    const refundResponse = await initiateRefund({
      originalMerchantOrderId,
      merchantRefundId,
      amount: record.amountPaise,
    });
    const { summary } = await updateRefundRecord(orderId, merchantRefundId, {
      state:    String(refundResponse?.state || 'PENDING').toUpperCase(),
      refundId: refundResponse?.refundId || null,
    });
    console.log(`💰 Refund ${merchantRefundId} for order ${orderId}: ₹${record.amountPaise / 100} → ${refundResponse?.state}`);
    return res.status(200).json({
      success: true,
      message: 'Refund initiated. PhonePe usually completes it within a few days.',
      data: { merchantRefundId, amount: record.amountPaise / 100, state: refundResponse?.state || 'PENDING', ...toRupeeSummary(summary) },
    });
  } catch (err) {
    console.error('❌ PhonePe refund call failed:', err.message);
    let summary = null;
    try {
      ({ summary } = await updateRefundRecord(orderId, merchantRefundId, { state: 'FAILED', error: String(err.message).slice(0, 300) }));
    } catch (e2) {
      console.error('❌ Could not record refund failure:', e2.message);
    }
    return res.status(502).json({
      success: false,
      message: 'PhonePe refund request failed. Nothing was refunded; you can try again.',
      detail: NODE_ENV !== 'production' ? err.message : undefined,
      data: summary ? toRupeeSummary(summary) : undefined,
    });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/payments/refund/:orderId[?refresh=1]
// Auth: admin — refund history and balance; refresh=1 re-checks unfinished refunds with PhonePe
// ─────────────────────────────────────────────────────────────────────────────
export const getRefundsHandler = async (req, res) => {
  try {
    const order = await Order.findByPk(req.params.orderId);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found' });

    let summary = refundSummary(order);
    if (req.query.refresh === '1' || req.query.refresh === 'true') {
      for (const r of summary.refunds) {
        if (r.state === 'COMPLETED' || r.state === 'FAILED') continue;
        try {
          const st = await getRefundStatus(r.merchantRefundId);
          if (st?.state) ({ summary } = await updateRefundRecord(order.id, r.merchantRefundId, { state: String(st.state).toUpperCase() }));
        } catch (e) {
          console.warn(`⚠️  Refund status check failed for ${r.merchantRefundId}: ${e.message}`);
        }
      }
    }
    const fresh = await Order.findByPk(order.id, { attributes: ['id', 'paymentStatus'] });
    return res.status(200).json({
      success: true,
      data: {
        orderId:       order.id,
        paymentStatus: fresh?.paymentStatus || order.paymentStatus,
        canRefund:     !!order.merchantOrderId && order.paymentStatus === 'paid' && REFUNDABLE_ORDER_STATUSES.includes(order.orderStatus),
        ...toRupeeSummary(summary),
      },
    });
  } catch (err) {
    console.error('❌ getRefundsHandler error:', err);
    return res.status(500).json({ success: false, message: 'Could not load refunds' });
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/payments/test   (non-production only)
// ─────────────────────────────────────────────────────────────────────────────
export const testPaymentHandler = async (req, res) => {
  const { merchantOrderId = `TEST_${Date.now()}` } = req.body;

  try {
    // Just check the SDK initialises and credentials resolve
    const config = await checkPhonePeConfig();
    return res.status(200).json({
      success: true,
      message: 'Config check passed',
      config,
      callbackUrl: buildCallbackUrl() || '(none — polling mode)',
    });
  } catch (err) {
    // SEC-015: no internal error text for clients
    console.error('PhonePe config check failed:', err.message);
    return res.status(500).json({ success: false, message: 'PhonePe configuration check failed' });
  }
};

// ── SEC-005: app return-link allow-list + HTML escaping ──────────────────────
// The mobile app sends Linking.createURL('payment-return'):
//   release/dev builds → mobileapp://payment-return ; Expo Go (non-production only) → exp://host:port/--/payment-return
// Extra schemes can be allowed with APP_RETURN_URL_SCHEMES=scheme1,scheme2
const allowedReturnSchemes = () => {
  const fromEnv = (process.env.APP_RETURN_URL_SCHEMES || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  const base = ['mobileapp'];
  if (process.env.NODE_ENV !== 'production') base.push('exp', 'exps', 'exp+mobileapp');
  return new Set([...base, ...fromEnv]);
};

export const isAllowedAppReturnUrl = (raw) => {
  if (typeof raw !== 'string' || !raw || raw.length > 500 || /[\s"'<>`\\]/.test(raw)) return false;
  let u;
  try { u = new URL(raw); } catch { return false; }
  const scheme = u.protocol.replace(/:$/, '').toLowerCase();
  if (!allowedReturnSchemes().has(scheme)) return false;
  if (u.username || u.password) return false;
  const target = `${u.host}${u.pathname}`.toLowerCase();
  return /(^|\/)payment-return\/?$/.test(target);
};

const escapeHtml = (str) => String(str)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/payments/app-redirect
// Bounces the PhonePe redirect to the app's deep link
// ─────────────────────────────────────────────────────────────────────────────
export const appRedirectHandler = (req, res) => {
  // SEC-005: only the app's own payment-return deep link is accepted, and it is escaped before use
  const url = typeof req.query.url === 'string' ? req.query.url : '';
  if (!isAllowedAppReturnUrl(url)) {
    return res.status(400).type('text/plain').send('Invalid return link');
  }
  const safeHref = escapeHtml(url);
  res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  
  res.send(`
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>Returning to App...</title>
      <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
      <meta http-equiv="refresh" content="1;url=${safeHref}">
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;800&display=swap" rel="stylesheet">
      <style>
        body {
          margin: 0;
          padding: 0;
          font-family: 'Inter', sans-serif;
          background-color: #FAF9F6;
          color: #111827;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          min-height: 100vh;
          text-align: center;
        }
        .container {
          background: #FFFFFF;
          padding: 40px 30px;
          border-radius: 24px;
          box-shadow: 0 10px 40px rgba(0, 0, 0, 0.05);
          max-width: 90%;
          width: 400px;
          border: 1px solid #F3F4F6;
        }
        .logo-wrapper {
          margin: 0 auto 24px;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .app-logo {
          width: 80px;
          height: auto;
          object-fit: contain;
        }
        h2 {
          margin: 0 0 10px;
          font-size: 24px;
          font-weight: 800;
          color: #111827;
        }
        p {
          margin: 0 0 24px;
          color: #6B7280;
          font-size: 15px;
          line-height: 1.5;
        }
        .btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 100%;
          padding: 16px 0;
          background-color: #111827;
          color: #FFFFFF;
          text-decoration: none;
          border-radius: 12px;
          font-weight: 600;
          font-size: 16px;
          transition: transform 0.2s, background-color 0.2s;
          box-sizing: border-box;
        }
        .btn:active {
          transform: scale(0.96);
        }
        .spinner-container {
          display: flex;
          justify-content: center;
          margin-top: 30px;
        }
        .spinner {
          width: 24px;
          height: 24px;
          border: 3px solid rgba(255, 193, 7, 0.3);
          border-radius: 50%;
          border-top-color: #FFC107;
          animation: spin 1s ease-in-out infinite;
        }
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
        .debug {
          margin-top: 20px;
          font-size: 12px;
          color: #9CA3AF;
        }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="logo-wrapper">
          <img src="${cachedLogoBase64 || '/uploads/sk.png'}" alt="App Logo" class="app-logo" />
        </div>
        <h2>Transaction Processed</h2>
        <p>Please return to the app to check your payment status and complete your order.</p>
        <a href="${safeHref}" class="btn" id="redirectBtn">Return to App</a>
        
        <div class="spinner-container">
          <div class="spinner"></div>
        </div>
        <p class="debug">If you are not redirected automatically within a few seconds, tap the button above.</p>
      </div>

<!-- auto-redirect via meta refresh (inline scripts are blocked by CSP) -->
    </body>
    </html>
  `);
};