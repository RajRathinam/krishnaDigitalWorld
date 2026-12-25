// models/Otp.js
import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';
import CryptoJS from 'crypto-js';
import crypto from 'crypto';

// SEC-023: OTPs are stored as a keyed one-way hash (HMAC-SHA256 over phone + purpose + code, key = OTP_SECRET_KEY),
// not reversibly encrypted. Records written before this change (AES) are still verified for the few minutes they live.
const HASH_PREFIX = 'h1:';
const otpKey = () => {
  if (!process.env.OTP_SECRET_KEY) throw new Error('OTP_SECRET_KEY is not set');
  return process.env.OTP_SECRET_KEY;
};
export const hashOtp = (phone, purpose, code) =>
  HASH_PREFIX + crypto.createHmac('sha256', otpKey()).update(`${phone}|${purpose}|${code}`).digest('hex');

const Otp = sequelize.define('Otp', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  phone: {
    type: DataTypes.STRING(20),
    allowNull: false
  },
  otp: {
    type: DataTypes.STRING(255),
    allowNull: false
  },
  purpose: {
    type: DataTypes.ENUM('register', 'login', 'reset'),
    allowNull: false
  },
  expiresAt: {
    type: DataTypes.DATE,
    allowNull: false
  },
  isUsed: {
    type: DataTypes.BOOLEAN,
    defaultValue: false
  }
}, {
  tableName: 'otps',
  underscored: true, // Add this line - VERY IMPORTANT
  timestamps: true,  // This adds createdAt and updatedAt
  // PERF-008: indexes for the frequent filters and sorts (the same ones scripts/db008_add_indexes.js adds to an existing database)
  indexes: [
    { name: 'idx_otps_phone_purpose_used', fields: ['phone', 'purpose', 'is_used'] }
  ],
  hooks: {
    beforeCreate: (otp) => {
      // Store only a keyed hash of the code (SEC-023)
      otp.otp = hashOtp(otp.phone, otp.purpose, String(otp.otp));
    }
  }
});

// Instance method to verify OTP
Otp.prototype.verifyOtp = function(inputOtp) {
  let matches = false;
  const input = String(inputOtp);
  if (typeof this.otp === 'string' && this.otp.startsWith(HASH_PREFIX)) {
    const expected = Buffer.from(this.otp);
    const actual = Buffer.from(hashOtp(this.phone, this.purpose, input));
    matches = expected.length === actual.length && crypto.timingSafeEqual(expected, actual); // constant-time compare
  } else {
    // legacy record created before the hashing change (AES), valid for minutes only
    const decrypted = CryptoJS.AES.decrypt(this.otp, otpKey()).toString(CryptoJS.enc.Utf8);
    matches = decrypted === input;
  }
  return matches && !this.isUsed && new Date() < this.expiresAt;
};

export default Otp;