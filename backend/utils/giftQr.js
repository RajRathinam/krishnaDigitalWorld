import crypto from 'crypto';
import { QueryTypes } from 'sequelize';
import sequelize from '../config/database.js';

/**
 * Offline gift QR codes: printed static store QRs, one per cadre (admin > Gift Cadres & QR):
 *   {"secret": GIFT_QR_SECRET, "category": "<cadre code>"}
 * (Client decision 2026-12-25: the signed per-bill QR of SEC-009 was taken out; the static flow is the only one.)
 */

export const MAX_PURCHASE_AMOUNT = 10000000; // 1 crore; column is DECIMAL(10,2)

const MIN_STATIC_SECRET_LENGTH = 16;
const CLAIM_LOCK_NAME = 'skdw_offline_gift_claim';
const CLAIM_LOCK_TIMEOUT_SECONDS = 10;

/** Positive amount up to MAX_PURCHASE_AMOUNT, rounded to paise. Returns null when invalid. */
export const parsePurchaseAmount = (value) => {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  // Customers type the amount by hand: allow "5,000", " 5000 ", "₹5000", "5000." (rounded to paise)
  const s = String(value).replace(/[\s,₹]/g, '');
  if (s.length > 15 || !/^\d+(\.\d*)?$/.test(s)) return null;
  const n = Math.round(Number(s) * 100) / 100;
  if (!Number.isFinite(n) || n <= 0 || n > MAX_PURCHASE_AMOUNT) return null;
  return n;
};

const safeEqual = (a, b) => {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
};

/** Static store QR secret: constant-time compare; fails closed if GIFT_QR_SECRET is missing/short. */
export const verifyStaticSecret = (secret) => {
  const expected = process.env.GIFT_QR_SECRET;
  if (typeof expected !== 'string' || expected.length < MIN_STATIC_SECRET_LENGTH) return false;
  if (typeof secret !== 'string' || secret.length === 0 || secret.length > 500) return false;
  return safeEqual(secret, expected);
};

/** What the store QR of a cadre contains (same content as the QRs printed before), or null while GIFT_QR_SECRET is missing/short. */
export const buildQrPayload = (code) => {
  const secret = process.env.GIFT_QR_SECRET;
  return verifyStaticSecret(secret) ? JSON.stringify({ secret, category: code }) : null;
};

// In-process queue: waiting requests do not hold a DB connection (pool max is small).
let claimQueue = Promise.resolve();
const runExclusive = (fn) => {
  const run = claimQueue.then(fn, fn);
  claimQueue = run.catch(() => {});
  return run;
};

/**
 * Run fn() while holding a MySQL named lock, so two parallel claims (also across server processes) cannot
 * both pass the "already claimed today" check. Offline claims are low volume, so one
 * global lock is fine.
 *
 * The lock lives on its own pinned connection (a read-only transaction that only runs GET_LOCK/RELEASE_LOCK).
 * fn() must run its checks and INSERT as normal autocommit queries (no transaction): the insert is then already
 * committed when the lock is released, so the next claim always sees it.
 * Returns { locked: false } if the lock could not be taken within the timeout.
 */
export const withClaimLock = (fn) => runExclusive(() =>
  sequelize.transaction(async (lockConn) => {
    const rows = await sequelize.query('SELECT GET_LOCK(:name, :timeout) AS ok', {
      replacements: { name: CLAIM_LOCK_NAME, timeout: CLAIM_LOCK_TIMEOUT_SECONDS },
      type: QueryTypes.SELECT,
      transaction: lockConn,
    });
    if (Number(rows?.[0]?.ok) !== 1) return { locked: false };
    try {
      return { locked: true, value: await fn() };
    } finally {
      await sequelize.query('SELECT RELEASE_LOCK(:name) AS ok', {
        replacements: { name: CLAIM_LOCK_NAME },
        type: QueryTypes.SELECT,
        transaction: lockConn,
      }).catch(() => {});
    }
  }));
