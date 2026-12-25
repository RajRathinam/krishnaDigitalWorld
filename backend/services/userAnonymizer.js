/**
 * DB-001: remove a user without losing financial records.
 *
 * Orders, reviews, user coupons and offline gift claims must survive the removal of
 * a user account (tax / revenue history). Instead of deleting the user row we
 * anonymise it: personal data is wiped, the row (and its id) stays so every record
 * that points at it stays valid.
 *
 * Kept: orders (including the shipping snapshot stored on the order - legal/tax
 * record), reviews, user_coupons, offline_gift_claims, customer_code.
 * Wiped: name, phone, email, slug, addresses, date of birth, profile image path,
 * push token, OTPs, cart, notifications.
 */
import { User, Cart, Notification, Otp, sequelize } from '../models/index.js';
import { USER_RECORD_MODELS } from '../models/User.js';

export const ANONYMIZED_NAME = 'Deleted User';

/** Unique, regex-valid and impossible to collide with a real number (E.164 never starts with +0). */
export const anonymizedPhone = (id) => `+0${String(id).padStart(11, '0')}`;
export const anonymizedSlug = (id) => `deleted-user-${id}`;

export const isAnonymized = (user) => !!user && user.slug === anonymizedSlug(user.id);

/** How many records (per model) still reference this user. */
export const countUserRecords = async (userId, transaction) => {
  const counts = {};
  for (const name of USER_RECORD_MODELS) {
    const model = sequelize.models[name];
    counts[name] = model ? await model.count({ where: { userId }, transaction }) : 0;
  }
  return counts;
};

const runInTransaction = async (transaction, work) => {
  if (transaction) return work(transaction);
  return sequelize.transaction(work);
};

/**
 * Anonymise one user. Idempotent. Refuses admins (callers must demote first).
 * Returns { status: 'not_found' | 'already' | 'anonymized' }.
 */
export const anonymizeUser = async (userId, { transaction } = {}) =>
  runInTransaction(transaction, async (t) => {
    const user = await User.findByPk(userId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!user) return { status: 'not_found' };
    if (isAnonymized(user)) return { status: 'already' };
    if (user.role === 'admin') {
      const err = new Error('Admin accounts cannot be anonymised; change the role first');
      err.code = 'ANONYMIZE_ADMIN_REFUSED';
      throw err;
    }

    const oldPhone = user.phone;
    // Rows that only make sense for a live account
    await Otp.destroy({ where: { phone: oldPhone }, transaction: t });
    await Cart.destroy({ where: { userId: user.id }, transaction: t });
    await Notification.destroy({ where: { userId: user.id }, transaction: t });

    await User.update({
      name: ANONYMIZED_NAME,
      slug: anonymizedSlug(user.id),
      phone: anonymizedPhone(user.id),
      email: null,
      profileImage: null,
      expoPushToken: null,
      fcmToken: null,
      dateOfBirth: null,
      address: null,
      additionalAddresses: [],
      isActive: false,
      isVerified: false,
    }, { where: { id: user.id }, transaction: t, hooks: false, validate: false });

    return { status: 'anonymized' };
  });

/**
 * Hard-delete the user if nothing references it, otherwise anonymise.
 * Returns { status: 'not_found' | 'deleted' | 'anonymized' | 'already', records }.
 */
export const removeOrAnonymizeUser = async (userId, { transaction } = {}) =>
  runInTransaction(transaction, async (t) => {
    const user = await User.findByPk(userId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!user) return { status: 'not_found' };
    if (isAnonymized(user)) return { status: 'already' };

    const records = await countUserRecords(user.id, t);
    if (Object.values(records).some((n) => n > 0)) {
      const result = await anonymizeUser(user.id, { transaction: t });
      return { ...result, records };
    }
    await user.destroy({ transaction: t });
    return { status: 'deleted', records };
  });
