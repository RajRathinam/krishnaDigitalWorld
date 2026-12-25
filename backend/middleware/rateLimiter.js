import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { initRateLimitStore, nextRateLimitStore } from '../utils/rateLimitStore.js';

// PERF-011: shared counters through Redis when REDIS_URL is set (otherwise per-process memory). Decided before the limiters are built.
await initRateLimitStore();

// ─────────────────────────────────────────────────────────────────────────────
// SEC-004: rate limits that actually apply.
//  - Every limiter is created ONCE at module load (a limiter created per request never triggers).
//  - Login/register/resend (each sends an SMS) are limited per phone number AND per IP.
//  - Admin limits are per admin user, not per IP (an office shares one IP).
//  - All numbers can be tuned in .env (names below). Counters live in memory, per server process, unless REDIS_URL is set (PERF-011).
// ─────────────────────────────────────────────────────────────────────────────

const envInt = (name, fallback) => {
  const n = parseInt(process.env[name], 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

const ipKey = (req) => ipKeyGenerator(req.ip || '');
const phoneDigits = (req) => String(req.body?.phone || '').replace(/\D/g, '').slice(-10);

const make = (windowMs, max, message, keyGenerator, extra = {}) => rateLimit({
  windowMs,
  max,
  keyGenerator,
  message: { success: false, code: 'RATE_LIMITED', message },
  standardHeaders: true,
  legacyHeaders: false,
  store: nextRateLimitStore(),
  ...extra,
});

/** OTP verification (SEC-002): per phone number, so one account cannot be brute-forced across many IPs. */
export const otpVerifyLimiter = make(
  15 * 60 * 1000,
  envInt('OTP_VERIFY_MAX_PER_15MIN', 10),
  'Too many OTP attempts for this number. Please try again after 15 minutes.',
  (req) => {
    const d = phoneDigits(req);
    return d ? `otp-verify:${d}` : `otp-verify-ip:${ipKey(req)}`;
  },
  {
    // keep the response code introduced with SEC-002
    message: {
      success: false,
      code: 'OTP_VERIFY_RATE_LIMITED',
      message: 'Too many OTP attempts for this number. Please try again after 15 minutes.',
    },
  },
);

/** Actions that SEND an OTP SMS (login, register, resend): per phone number ... */
export const otpSendPhoneLimiter = make(
  15 * 60 * 1000,
  envInt('OTP_SEND_MAX_PER_PHONE_15MIN', 5),
  'Too many OTP requests for this number. Please try again after 15 minutes.',
  (req) => {
    const d = phoneDigits(req);
    return d ? `otp-send:${d}` : `otp-send-ip:${ipKey(req)}`;
  },
);

/** ... and per IP (stops one client cycling through many phone numbers). */
export const otpSendIpLimiter = make(
  15 * 60 * 1000,
  envInt('OTP_SEND_MAX_PER_IP_15MIN', 30),
  'Too many OTP requests from this network. Please try again after 15 minutes.',
  (req) => `otp-send-ip:${ipKey(req)}`,
);

/** Backwards-compatible names (both now enforce real limits). */
export const authLimiter = otpSendIpLimiter;
export const otpLimiter = otpSendPhoneLimiter;

/** General API limit per IP (applied to /api in production, see server.js). */
export const apiLimiter = make(
  15 * 60 * 1000,
  envInt('API_RATE_LIMIT_PER_15MIN', 1500), // generous: mobile carriers put many customers behind one IP
  'Too many requests from this network. Please try again in a few minutes.',
  (req) => `api:${ipKey(req)}`,
  {
    // PhonePe server-to-server callbacks and health checks are never limited
    skip: (req) => req.originalUrl.startsWith('/api/payments/callback') || req.originalUrl.startsWith('/api/health'),
  },
);

/** Admin panel: per signed-in admin (falls back to IP). Mounted after authenticate. */
export const adminLimiter = make(
  15 * 60 * 1000,
  envInt('ADMIN_RATE_LIMIT_PER_15MIN', 1500),
  'Too many admin requests. Please slow down and try again in a few minutes.',
  (req) => (req.user?.id ? `admin:${req.user.id}` : `admin-ip:${ipKey(req)}`),
);

/** User data export: per admin user. */
export const exportLimiter = make(
  60 * 60 * 1000,
  envInt('EXPORT_RATE_LIMIT_PER_HOUR', 5),
  'Too many export requests. Please try again after 1 hour.',
  (req) => (req.user?.id ? `export:${req.user.id}` : `export-ip:${ipKey(req)}`),
);

/** Coupon code checks: stops guessing codes. Per customer. */
export const couponValidateLimiter = make(
  15 * 60 * 1000,
  envInt('COUPON_VALIDATE_MAX_PER_15MIN', 30),
  'Too many coupon attempts. Please try again after 15 minutes.',
  (req) => (req.user?.id ? `coupon:${req.user.id}` : `coupon-ip:${ipKey(req)}`),
);

/** Public order tracking (SEC-013): per IP, so tracking ids cannot be enumerated quickly. */
export const trackOrderLimiter = make(
  15 * 60 * 1000,
  envInt('TRACK_ORDER_MAX_PER_15MIN', 30),
  'Too many tracking requests. Please try again after 15 minutes.',
  (req) => `track-ip:${ipKey(req)}`,
);

/** Public ad view/click counters (SEC-019): per IP, on top of the per-ad de-duplication in utils/adEventGuard.js. */
export const adEventLimiter = make(
  15 * 60 * 1000,
  envInt('AD_EVENT_MAX_PER_15MIN', 120),
  'Too many requests. Please try again later.',
  (req) => `adevent-ip:${ipKey(req)}`,
);

/** Gift scans / claims: per customer. */
export const giftClaimLimiter = make(
  15 * 60 * 1000,
  envInt('GIFT_CLAIM_MAX_PER_15MIN', 10),
  'Too many gift attempts. Please try again after 15 minutes.',
  (req) => (req.user?.id ? `gift:${req.user.id}` : `gift-ip:${ipKey(req)}`),
);

/**
 * Per-user limiter factory. Call it ONCE when defining a route (e.g. router.post('/x', authenticate,
 * userRateLimiter(50, 15), handler)); the limiter instance is created here, not per request.
 */
export const userRateLimiter = (maxRequests = 100, windowMinutes = 15) => make(
  windowMinutes * 60 * 1000,
  maxRequests,
  `Too many requests. Please try again after ${windowMinutes} minutes.`,
  (req) => (req.user?.id ? `user:${req.user.id}` : `user-ip:${ipKey(req)}`),
);
