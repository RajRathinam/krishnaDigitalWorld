import { auditAction } from '../utils/audit.js'; // TECH-005
// routes/paymentRoutes.js
import express from 'express';
import {
  initiatePaymentHandler,
  handleCallback,
  checkStatusHandler,
  initiateRefundHandler,
  getRefundsHandler,
  checkPhonePeConfigHandler,
  testPaymentHandler,
  appRedirectHandler,
} from '../controllers/paymentController.js';
import { authenticate, requireAdmin } from '../middleware/auth.js';

const router = express.Router();

// ── Public ────────────────────────────────────────────────────────────────────

// Debugging aid for credentials / SDK setup. SEC-015: admin only (it reports the PhonePe environment and merchant id)
router.get('/check-config', authenticate, requireAdmin, checkPhonePeConfigHandler);

// Bounce PhonePe redirect back to app
router.get('/app-redirect', appRedirectHandler);

// PhonePe server-to-server callback — no auth, HMAC-verified inside handler
router.post('/callback', handleCallback);

// ── Authenticated (any customer) ──────────────────────────────────────────────

// Initiate a new PhonePe payment session
router.post('/initiate', authenticate, initiatePaymentHandler);

// Poll payment status after returning from PhonePe page
// This is the PRIMARY verification path on localhost (callback won't fire)
router.get('/status/:merchantOrderId', authenticate, checkStatusHandler);

// ── Authenticated (admin only) ────────────────────────────────────────────────

router.post('/refund/:orderId', authenticate, requireAdmin, auditAction('payment.refund', { entity: 'Order', idParam: 'orderId' }), initiateRefundHandler);
// LOG-022: refund history / balance (?refresh=1 re-checks unfinished refunds with PhonePe)
router.get('/refund/:orderId', authenticate, requireAdmin, getRefundsHandler);

// ── Dev / Staging only ────────────────────────────────────────────────────────

// TECH-003: only when NODE_ENV is exactly "development" (before: anything except "production", so a staging server with
// NODE_ENV=staging or an unset NODE_ENV also served them)
if (process.env.NODE_ENV === 'development') {
  // Quick SDK + config sanity check (no real payment initiated)
  router.post('/test', authenticate, testPaymentHandler);

  // Live SDK smoke-test — actually calls PhonePe UAT
  router.get('/debug-sdk', authenticate, requireAdmin, async (req, res) => {
    try {
      const { initiatePayment, checkPhonePeConfig } = await import('../services/phonePeService.js');

      const config = await checkPhonePeConfig();
      console.log('🔧 SDK debug config:', config);

      const testOrderId = `SDKTEST_${Date.now()}`;
      const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:8081';

      const response = await initiatePayment({
        merchantOrderId: testOrderId,
        amount:          10000, // ₹100
        redirectUrl:     `${frontendUrl}/payment/return?merchantOrderId=${testOrderId}`,
        callbackUrl:     null,  // intentionally null for local test
        customerName:    'SDK Test',
        mobileNumber:    '9999999999',
        customerEmail:   'test@example.com',
      });

      return res.json({
        success:    true,
        config,
        response,
        note: 'PhonePe UAT SDK test — redirectUrl should point to mercury-uat.phonepe.com',
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        error:   err.message,
        note:    'If this fails with "credentials invalid" or "mock mode", your PHONEPE_CLIENT_ID / PHONEPE_CLIENT_SECRET are wrong.',
      });
    }
  });
}

export default router;