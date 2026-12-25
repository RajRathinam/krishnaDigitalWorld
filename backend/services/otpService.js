import { Otp } from '../models/index.js';
import { Op } from 'sequelize';
import { generateOtpDigits } from '../utils/secureRandom.js';
import { sendOTPSMS } from './smsService.js';


// Local development only: fixed OTP, no SMS sent.
// Must be explicitly NODE_ENV=development, so a missing/other value (production) uses real OTPs.
const DEV_OTP = '123456';
export const isDevOtpMode = () => process.env.NODE_ENV === 'development';

/**
 * Generate a 6-digit OTP (fixed 123456 in local development)
 */
export const generateOTP = () => {
  if (isDevOtpMode()) return DEV_OTP;
  return generateOtpDigits(); // SEC-023: crypto.randomInt, not Math.random
};


/**
 * Create OTP record + send SMS
 */
export const createOTP = async (phone, purpose) => {
  try {
    // delete old OTPs
    await Otp.destroy({
      where: { phone, purpose }
    });

    const otp = generateOTP();

    const expiresAt = new Date(
      Date.now() + (process.env.OTP_EXPIRY_MINUTES || 10) * 60 * 1000
    );

    const otpRecord = await Otp.create({
      phone,
      otp,
      purpose,
      expiresAt,
      isUsed: false
    });

    // Send SMS only outside local development
    if (isDevOtpMode()) {
      console.log(`[DEV OTP] ${phone} (${purpose}) -> ${otp} (SMS skipped)`);
    } else {
      await sendOTPSMS(phone, otp, purpose);
    }

    return {
      success: true,
      otpRecord,
      otp
    };

  } catch (error) {
    console.error('Error creating OTP:', error);
    throw error;
  }
};


// ---- Brute-force protection (SEC-002) ----
// Each OTP record accepts at most MAX_OTP_ATTEMPTS wrong guesses; then it is invalidated and a new OTP must be requested.
// Counters are keyed by OTP record id, so a new OTP starts a fresh count. Once a record hits the limit it stays locked
// (even for in-flight requests) until it expires.
const MAX_OTP_ATTEMPTS = Math.max(1, parseInt(process.env.OTP_MAX_ATTEMPTS, 10) || 5);
const failedOtpAttempts = new Map(); // otpRecordId -> { count, expiresAt }

const pruneFailedOtpAttempts = () => {
  if (failedOtpAttempts.size < 1000) return;
  const now = Date.now();
  for (const [id, entry] of failedOtpAttempts) {
    if (new Date(entry.expiresAt).getTime() < now) failedOtpAttempts.delete(id);
  }
};

const TOO_MANY_ATTEMPTS = {
  success: false,
  code: 'OTP_ATTEMPTS_EXCEEDED',
  message: 'Too many incorrect attempts. Please request a new OTP.'
};

/**
 * Verify OTP
 */
export const verifyOTP = async (phone, inputOtp, purpose) => {
  try {
    const otpRecord = await Otp.findOne({
      where: {
        phone,
        purpose,
        isUsed: false
      },
      order: [['id', 'DESC']]
    });

    if (!otpRecord) {
      return { success: false, message: 'OTP not found or used' };
    }

    if (new Date() > otpRecord.expiresAt) {
      await otpRecord.update({ isUsed: true });
      return { success: false, message: 'OTP expired' };
    }

    // Locked after too many wrong guesses (checked before comparing, so even a correct guess is refused)
    const attempts = failedOtpAttempts.get(otpRecord.id);
    if (attempts && attempts.count >= MAX_OTP_ATTEMPTS) {
      return { ...TOO_MANY_ATTEMPTS };
    }

    const isValid = otpRecord.verifyOtp(String(inputOtp));

    if (!isValid) {
      const count = (attempts?.count || 0) + 1;
      failedOtpAttempts.set(otpRecord.id, { count, expiresAt: otpRecord.expiresAt });
      pruneFailedOtpAttempts();

      if (count >= MAX_OTP_ATTEMPTS) {
        await otpRecord.update({ isUsed: true }); // invalidate in DB as well
        console.warn(`[otp-security] OTP ${otpRecord.id} (${purpose}) locked after ${count} failed attempts`);
        return { ...TOO_MANY_ATTEMPTS };
      }

      const left = MAX_OTP_ATTEMPTS - count;
      return { success: false, message: `Invalid OTP. ${left} attempt${left === 1 ? '' : 's'} left.` };
    }

    failedOtpAttempts.delete(otpRecord.id);
    await otpRecord.update({ isUsed: true });

    return { success: true, message: 'OTP verified' };

  } catch (error) {
    console.error('Verify error:', error);
    throw error;
  }
};


/**
 * Resend OTP
 */
export const resendOTP = async (phone, purpose) => {
  await Otp.destroy({
    where: { phone, purpose, isUsed: false }
  });

  return await createOTP(phone, purpose);
};


/**
 * Cleanup expired OTPs
 */
export const cleanupExpiredOTPs = async () => {
  return await Otp.destroy({
    where: {
      expiresAt: { [Op.lt]: new Date() }
    }
  });
};


// SEC-023: getOTPDetails() (a debug helper that decrypted the stored OTP) was removed - stored OTPs are one-way hashes now.
