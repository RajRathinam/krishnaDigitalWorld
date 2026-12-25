import crypto from 'crypto';

/**
 * SEC-023: random values for OTPs and coupon codes come from the operating system's CSPRNG (crypto.randomInt),
 * not Math.random(), whose output can be predicted from a few observed values.
 */

/** 6-digit OTP, 100000-999999 */
export const generateOtpDigits = () => String(crypto.randomInt(100000, 1000000));

const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const pick = (chars) => chars[crypto.randomInt(chars.length)];

/** 6 letters, at least one upper-case and one lower-case, shuffled (Fisher-Yates with crypto.randomInt). */
export const generateCouponCode = () => {
  const all = UPPER + LOWER;
  const chars = [pick(UPPER), pick(LOWER)];
  for (let i = 0; i < 4; i++) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
};
