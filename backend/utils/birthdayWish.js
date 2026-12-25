import { User, Coupon, UserCoupon, Notification, sequelize } from '../models/index.js';
import { Op, fn, col, where } from 'sequelize';
import { shopDateParts } from './shopTime.js';
import { sendPushNotification } from '../services/notificationService.js';

const isLeapYear = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

export const BIRTHDAY_DISCOUNTS = [10, 15, 20]; // % offered from the admin panel
export const DEFAULT_BIRTHDAY_DISCOUNT = 15; // automatic coupon of the daily job
export const BIRTHDAY_LIMITS = { title: 100, message: 500 };
const COUPON_DAYS = 7;

export const DEFAULT_WISH_TITLE = 'Happy Birthday, {name}! 🎂';
export const DEFAULT_WISH_MESSAGE = 'Wishing you a wonderful birthday and a year full of joy! Thank you for being a part of the Sri Krishna Digital World family.';

/** The daily job also sends the wish (in-app + push) unless BIRTHDAY_AUTO_WISH=false */
export const isAutoWishEnabled = () => String(process.env.BIRTHDAY_AUTO_WISH ?? 'true').trim().toLowerCase() !== 'false';

/** One coupon code per customer per year, so the job can run any number of times (restarts, several servers) without duplicates. */
export const birthdayCouponCode = (userId, year) => `BDAY${year}U${userId}`;

/** First name for the greeting ("Customer" when unknown) */
export const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || 'Customer';

/** {name} in a template becomes the customer's first name */
export const fillTemplate = (text, user) => String(text || '').replace(/\{name\}/gi, firstName(user?.name));

/** month (1-12) and day of a DATEONLY birthday ("1995-12-25" or a Date), or null */
export const birthdayMonthDay = (dob) => {
  if (!dob) return null;
  if (typeof dob === 'string') {
    const m = dob.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? { month: +m[2], day: +m[3] } : null;
  }
  const d = new Date(dob);
  return Number.isNaN(d.getTime()) ? null : { month: d.getUTCMonth() + 1, day: d.getUTCDate() };
};

/** Month/day pairs that celebrate today (born on 29 February: 28 February in years without a 29th) */
export const todaysBirthdayMatches = (now = new Date()) => {
  const { year, month, day } = shopDateParts(now);
  const matches = [{ m: month, d: day }];
  if (month === 2 && day === 28 && !isLeapYear(year)) matches.push({ m: 2, d: 29 });
  return { year, matches };
};

/** Is it this date of birth's birthday today, on the shop's calendar? */
export const isBirthdayToday = (dob, now = new Date()) => {
  const md = birthdayMonthDay(dob);
  if (!md) return false;
  return todaysBirthdayMatches(now).matches.some(({ m, d }) => m === md.month && d === md.day);
};

/** SQL filter: date_of_birth falls on today (shop calendar) */
export const birthdayTodayWhere = (now = new Date()) => ({
  [Op.or]: todaysBirthdayMatches(now).matches.map(({ m, d }) => ({
    [Op.and]: [where(fn('MONTH', col('date_of_birth')), m), where(fn('DAY', col('date_of_birth')), d)]
  }))
});

// Birthday wishes are stored as 'custom' notifications with data.kind = 'birthday' and data.year (no schema change needed)
// (JSON paths as literals: Sequelize would escape the "$" of a JSON path inside fn() arguments)
const wishFilter = (year) => [
  { type: 'custom' },
  sequelize.where(sequelize.literal("JSON_UNQUOTE(JSON_EXTRACT(`Notification`.`data`, '$.kind'))"), 'birthday'),
  sequelize.where(sequelize.literal("CAST(JSON_EXTRACT(`Notification`.`data`, '$.year') AS UNSIGNED)"), Number(year)),
];

/** userId -> createdAt of this year's birthday wish, for the given users */
export const findWishesSent = async (userIds, year) => {
  if (!userIds.length) return new Map();
  const rows = await Notification.findAll({
    where: { [Op.and]: [{ userId: { [Op.in]: userIds } }, ...wishFilter(year)] },
    attributes: ['userId', [col('Notification.created_at'), 'createdAt']],
    raw: true,
  });
  return new Map(rows.map((r) => [r.userId, r.createdAt]));
};

export const hasBirthdayWish = async (userId, year) => (await findWishesSent([userId], year)).has(userId);

/**
 * LOG-011: personal birthday coupon - only this customer can use it, once, for 7 days from the birthday.
 * Returns { coupon, created }. A coupon that already exists for this year is returned as it is.
 */
export const createBirthdayCoupon = async (user, today = new Date(), { discountValue = DEFAULT_BIRTHDAY_DISCOUNT } = {}) => {
  const { year } = shopDateParts(today);
  const code = birthdayCouponCode(user.id, year);
  const existing = await Coupon.findOne({ where: { code } });
  if (existing) return { coupon: existing, created: false };

  try {
    const coupon = await Coupon.create({
      code,
      description: 'Happy Birthday! Enjoy this special discount on your special day.',
      discountType: 'percentage',
      discountValue,
      minOrderAmount: 500,
      maxDiscount: 1000,
      validFrom: today,
      validUntil: new Date(today.getTime() + COUPON_DAYS * 24 * 60 * 60 * 1000),
      usageLimit: 1,
      isSingleUse: true,
      isActive: true,
      userIds: [user.id]
    });
    await UserCoupon.create({ userId: user.id, couponId: coupon.id, isUsed: false });
    return { coupon, created: true };
  } catch (error) {
    // Another server instance created it a moment earlier (unique code): treat as already done
    if (error.name === 'SequelizeUniqueConstraintError') {
      return { coupon: await Coupon.findOne({ where: { code } }), created: false };
    }
    throw error;
  }
};

const couponLine = (coupon) =>
  `Your birthday gift: ${Number(coupon.discountValue)}% off (up to ₹${Number(coupon.maxDiscount || 1000)}) on orders above ₹${Number(coupon.minOrderAmount || 500)} with code ${coupon.code}. Valid for ${COUPON_DAYS} days.`;

/**
 * Send the birthday wish: saved to the customer's in-app notification list and pushed to the phone (if the app has a token).
 * user needs id, name, fcmToken. Returns { pushed }.
 */
export const sendBirthdayWishTo = async (user, { title, message, coupon = null, year, sentBy = null } = {}) => {
  const t = fillTemplate(title || DEFAULT_WISH_TITLE, user).slice(0, BIRTHDAY_LIMITS.title);
  let body = fillTemplate(message || DEFAULT_WISH_MESSAGE, user).slice(0, BIRTHDAY_LIMITS.message);
  if (coupon) body = `${body}\n\n${couponLine(coupon)}`;

  const data = { kind: 'birthday', year, ...(coupon ? { couponId: coupon.id, couponCode: coupon.code, link: '/account/coupons' } : {}), ...(sentBy ? { sentBy } : {}) };
  await Notification.create({ userId: user.id, type: 'custom', title: t, body, data });
  const pushed = user.fcmToken ? await sendPushNotification(user.fcmToken, t, body, { type: 'custom', ...data }) : false;
  return { pushed };
};

/** Tell the customer about a birthday coupon given from the admin panel (in-app + push) */
export const sendBirthdayOfferTo = async (user, coupon, { year, sentBy = null } = {}) => {
  const title = `🎁 ${firstName(user.name)}, your birthday gift is here!`;
  const body = couponLine(coupon);
  const data = { kind: 'birthday_offer', year, couponId: coupon.id, couponCode: coupon.code, link: '/account/coupons', ...(sentBy ? { sentBy } : {}) };
  await Notification.create({ userId: user.id, type: 'custom', title, body, data });
  const pushed = user.fcmToken ? await sendPushNotification(user.fcmToken, title, body, { type: 'custom', ...data }) : false;
  return { pushed };
};

/**
 * Daily job: every birthday customer gets their own coupon (BDAY<year>U<id>, usable once, only by them) and, unless
 * BIRTHDAY_AUTO_WISH=false, a birthday wish in the app + a push alert. Safe to run many times a day: a customer gets
 * one coupon and one wish per year.
 * LOG-011 / PERF-006: per-customer coupon; the birthday filter runs in SQL (MONTH/DAY).
 */
export const checkBirthdaysAndSendWishes = async (now = new Date()) => {
  try {
    const { year } = shopDateParts(now);
    const todaysBirthdayUsers = await User.findAll({
      where: {
        role: 'customer',
        isActive: true,
        isVerified: true,
        dateOfBirth: { [Op.ne]: null },
        ...birthdayTodayWhere(now)
      },
      attributes: ['id', 'name', 'phone', 'email', 'dateOfBirth', 'fcmToken']
    });

    if (todaysBirthdayUsers.length === 0) {
      return { success: true, message: 'No birthdays today', count: 0, wishes: 0 };
    }

    const autoWish = isAutoWishEnabled();
    const wished = autoWish ? await findWishesSent(todaysBirthdayUsers.map((u) => u.id), year) : new Map();
    let coupons = 0;
    let wishes = 0;

    for (const user of todaysBirthdayUsers) {
      try {
        const { coupon, created } = await createBirthdayCoupon(user, now);
        if (created) coupons += 1;
        if (autoWish && !wished.has(user.id)) {
          await sendBirthdayWishTo(user, { coupon, year });
          wishes += 1;
          console.log(`🎂 Birthday wish sent to user ${user.id}`);
        }
      } catch (userError) {
        // one customer's problem must not stop the others
        console.error(`Birthday coupon/wish failed for user ${user.id}:`, userError.message);
      }
    }

    return {
      success: true,
      message: `Birthday wishes sent to ${wishes} customer(s), ${coupons} new coupon(s)`,
      count: wishes,
      coupons,
      wishes,
      users: todaysBirthdayUsers.map((user) => ({ id: user.id, name: user.name, phone: user.phone }))
    };
  } catch (error) {
    console.error('Error in birthday wish system:', error);
    throw error;
  }
};

/**
 * Check if today is user's birthday (shop calendar)
 */
export const isTodayBirthday = (dateOfBirth) => isBirthdayToday(dateOfBirth);

/**
 * Get upcoming birthdays (next 7 days)
 */
export const getUpcomingBirthdays = async (days = 7) => {
  try {
    const today = new Date();
    const upcomingDate = new Date(today);
    upcomingDate.setDate(today.getDate() + days);

    const users = await User.findAll({
      where: {
        role: 'customer',
        isActive: true,
        isVerified: true,
        dateOfBirth: {
          [Op.ne]: null,
          [Op.between]: [today, upcomingDate]
        }
      },
      attributes: ['id', 'name', 'phone', 'email', 'dateOfBirth'],
      order: [['dateOfBirth', 'ASC']]
    });

    return users;
  } catch (error) {
    console.error('Error getting upcoming birthdays:', error);
    throw error;
  }
};
