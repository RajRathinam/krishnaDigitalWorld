import { User, Coupon } from '../models/index.js';
import { Op } from 'sequelize';
import { shopDateParts } from '../utils/shopTime.js';
import {
  BIRTHDAY_DISCOUNTS,
  BIRTHDAY_LIMITS,
  birthdayCouponCode,
  birthdayTodayWhere,
  createBirthdayCoupon,
  findWishesSent,
  hasBirthdayWish,
  isAutoWishEnabled,
  isBirthdayToday,
  sendBirthdayOfferTo,
  sendBirthdayWishTo,
} from '../utils/birthdayWish.js';
import { isLikelyFcmToken } from '../services/notificationService.js';

const USER_ATTRS = ['id', 'name', 'phone', 'email', 'dateOfBirth', 'giftReceived', 'role', 'isActive', 'fcmToken'];

/**
 * @desc    Get today's birthdays (shop calendar) with this year's wish / offer status
 * @route   GET /api/birthdays/today?role=customer|all|admin|subadmin
 * @access  Private (birthdays.manage)
 */
export const getTodayBirthdays = async (req, res) => {
  try {
    const role = String(req.query.role || 'customer');
    const now = new Date();
    const { year } = shopDateParts(now);

    const where = { dateOfBirth: { [Op.ne]: null }, isActive: true, ...birthdayTodayWhere(now) };
    if (role !== 'all') where.role = ['customer', 'admin', 'subadmin'].includes(role) ? role : 'customer';

    const users = await User.findAll({ where, attributes: USER_ATTRS, order: [['role', 'ASC'], ['name', 'ASC']] });
    const ids = users.map((u) => u.id);
    const [wishes, coupons] = await Promise.all([
      findWishesSent(ids, year),
      ids.length
        ? Coupon.findAll({ where: { code: { [Op.in]: ids.map((id) => birthdayCouponCode(id, year)) } }, attributes: ['code', 'discountValue', 'validUntil'], raw: true })
        : [],
    ]);
    const couponByCode = new Map(coupons.map((c) => [c.code, c]));

    res.status(200).json({
      success: true,
      data: users.map((u) => {
        const coupon = couponByCode.get(birthdayCouponCode(u.id, year)) || null;
        return {
          id: u.id,
          name: u.name,
          phone: u.phone,
          email: u.email,
          dateOfBirth: u.dateOfBirth,
          giftReceived: u.giftReceived,
          role: u.role,
          canPush: isLikelyFcmToken(u.fcmToken), // the app is installed and can show a phone alert
          wishesSent: wishes.has(u.id),
          wishedAt: wishes.get(u.id) || null,
          offerSent: Boolean(coupon),
          couponCode: coupon?.code || null,
          couponDiscount: coupon ? Number(coupon.discountValue) : null,
          couponValidUntil: coupon?.validUntil || null,
        };
      }),
      meta: { year, autoWish: isAutoWishEnabled(), discounts: BIRTHDAY_DISCOUNTS, limits: BIRTHDAY_LIMITS },
    });
  } catch (error) {
    console.error('Get today birthdays error:', error);
    res.status(500).json({ success: false, message: 'Server error while fetching today birthdays' });
  }
};

const loadBirthdayUser = async (req, res) => {
  const id = Number(req.params.userId);
  const user = Number.isInteger(id) && id > 0 ? await User.findByPk(id, { attributes: USER_ATTRS }) : null;
  if (!user || !user.isActive) {
    res.status(404).json({ success: false, message: 'User not found' });
    return null;
  }
  if (!isBirthdayToday(user.dateOfBirth)) {
    res.status(400).json({ success: false, message: "It's not this user's birthday today" });
    return null;
  }
  return user;
};

/**
 * @desc    Send the birthday wish to a user: in-app notification + phone push (if the app is installed)
 * @route   POST /api/birthdays/:userId/wish   body { title?, message? }  ({name} = first name)
 * @access  Private (birthdays.manage)
 */
export const sendBirthdayWish = async (req, res) => {
  try {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    // customMessage: name the older admin build used
    const raw = req.body?.message ?? req.body?.customMessage;
    const message = typeof raw === 'string' ? raw.trim() : '';
    if (title.length > BIRTHDAY_LIMITS.title) return res.status(400).json({ success: false, message: `Title can be at most ${BIRTHDAY_LIMITS.title} characters.` });
    if (message.length > BIRTHDAY_LIMITS.message) return res.status(400).json({ success: false, message: `Message can be at most ${BIRTHDAY_LIMITS.message} characters.` });

    const user = await loadBirthdayUser(req, res);
    if (!user) return undefined;

    const { year } = shopDateParts();
    if (await hasBirthdayWish(user.id, year)) {
      return res.status(409).json({ success: false, code: 'ALREADY_WISHED', message: `Birthday wish was already sent to ${user.name} this year.` });
    }

    // A birthday coupon the customer already has this year is mentioned in the wish
    const coupon = await Coupon.findOne({ where: { code: birthdayCouponCode(user.id, year) } });
    const { pushed } = await sendBirthdayWishTo(user, { title: title || undefined, message: message || undefined, coupon, year, sentBy: req.user?.id });

    res.status(200).json({
      success: true,
      message: pushed ? `Birthday wish sent to ${user.name} (app + phone alert)` : `Birthday wish sent to ${user.name} (in the app's notification list)`,
      data: { userId: user.id, name: user.name, wishesSent: true, pushed },
    });
  } catch (error) {
    console.error('Send birthday wish error:', error);
    res.status(500).json({ success: false, message: 'Server error while sending birthday wish' });
  }
};

/**
 * @desc    Give a user this year's personal birthday coupon and tell them (in-app + push)
 * @route   POST /api/birthdays/:userId/offer   body { discountValue: 10 | 15 | 20 }
 * @access  Private (birthdays.manage)
 */
export const sendBirthdayOffer = async (req, res) => {
  try {
    const discountValue = Number(req.body?.discountValue ?? 15);
    if (!BIRTHDAY_DISCOUNTS.includes(discountValue)) {
      return res.status(400).json({ success: false, message: `Discount must be one of ${BIRTHDAY_DISCOUNTS.join(', ')}%.` });
    }

    const user = await loadBirthdayUser(req, res);
    if (!user) return undefined;

    const { year } = shopDateParts();
    const { coupon, created } = await createBirthdayCoupon(user, new Date(), { discountValue });
    if (!coupon) return res.status(500).json({ success: false, message: 'Could not create the birthday coupon' });
    if (!created) {
      return res.status(409).json({
        success: false,
        code: 'ALREADY_OFFERED',
        message: `${user.name} already has this year's birthday coupon ${coupon.code} (${Number(coupon.discountValue)}% off).`,
      });
    }

    const { pushed } = await sendBirthdayOfferTo(user, coupon, { year, sentBy: req.user?.id });
    res.status(200).json({
      success: true,
      message: `${discountValue}% birthday coupon ${coupon.code} sent to ${user.name}${pushed ? ' (app + phone alert)' : ''}`,
      data: { userId: user.id, name: user.name, offerSent: true, couponCode: coupon.code, discountValue, pushed },
    });
  } catch (error) {
    console.error('Send birthday offer error:', error);
    res.status(500).json({ success: false, message: 'Server error while sending birthday offer' });
  }
};
