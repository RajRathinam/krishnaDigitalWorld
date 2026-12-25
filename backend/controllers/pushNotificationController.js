import { Op } from 'sequelize';
import { User, Notification, PushCampaign } from '../models/index.js';
import { sendToTokens, isLikelyFcmToken } from '../services/notificationService.js';
import { getMessaging } from '../services/firebaseAdmin.js';
import { setAuditDetails } from '../utils/audit.js';
import { getAdminPagination } from '../utils/pagination.js';
import fs from 'fs';
import sharp from 'sharp';
import { detectImageType } from '../utils/imageGuard.js';
import { resolveUploadPath, discardUnusedUploads } from '../middleware/upload.js';
import { PUSH_IMAGE_MAX_BYTES, PUSH_IMAGE_MAX_MB } from '../config/uploadLimits.js';
import { startOfShopDay, endOfShopDay } from '../utils/shopTime.js';

export const LIMITS = { title: 100, body: 500, url: 500, selectedUsers: 1000 };
const NOTIFICATION_INSERT_BATCH = 1000;

// In-app route (/deals, /product/abc, /account/coupons?x=1) or an https link
const IN_APP_ROUTE = /^\/[A-Za-z0-9/_\-.~%?=&]*$/;
const isHttpsUrl = (value) => {
  try { return new URL(value).protocol === 'https:'; } catch { return false; }
};

// A picture uploaded from the admin form is stored as /uploads/push/<file>.jpg|png (relative, so it survives a domain change)
export const PUSH_IMAGE_PATH = /^\/uploads\/push\/[A-Za-z0-9_.-]+\.(jpe?g|png)$/i;

/** Public https base of this API (APP_URL), or null when it is not https (local dev): phones cannot load the picture then. */
export const publicApiBase = (env = process.env) => {
  const raw = String(env.APP_URL || '').trim().replace(/\/+$/, '');
  return isHttpsUrl(raw) ? raw : null;
};

/** The URL a phone loads: an https link as it is, an uploaded /uploads/push/... file under APP_URL, else null. */
export const toPublicImageUrl = (imageUrl, env = process.env) => {
  if (!imageUrl) return null;
  if (isHttpsUrl(imageUrl)) return imageUrl;
  if (PUSH_IMAGE_PATH.test(imageUrl)) {
    const base = publicApiBase(env);
    return base ? `${base}${imageUrl}` : null;
  }
  return null;
};

/** Validates the admin form. Returns { errors: string[], value } */
export const validateCampaign = (input = {}) => {
  const errors = [];
  const title = String(input.title ?? '').trim();
  const body = String(input.body ?? '').trim();
  const imageUrl = String(input.imageUrl ?? '').trim() || null;
  const link = String(input.link ?? '').trim() || null;
  const target = input.target === 'selected' ? 'selected' : (input.target === 'all' || input.target === undefined ? 'all' : null);

  if (!title) errors.push('Title is required.');
  else if (title.length > LIMITS.title) errors.push(`Title can be at most ${LIMITS.title} characters.`);
  if (!body) errors.push('Message is required.');
  else if (body.length > LIMITS.body) errors.push(`Message can be at most ${LIMITS.body} characters.`);
  if (imageUrl && (imageUrl.length > LIMITS.url || !(isHttpsUrl(imageUrl) || PUSH_IMAGE_PATH.test(imageUrl)))) {
    errors.push('Image must be an uploaded picture or a full https:// link.');
  }
  if (link && (link.length > LIMITS.url || !(IN_APP_ROUTE.test(link) || isHttpsUrl(link)))) {
    errors.push('Link must be an app screen starting with / (for example /deals) or a full https:// link.');
  }
  if (!target) errors.push('Target must be "all" or "selected".');

  let userIds = [];
  if (target === 'selected') {
    userIds = [...new Set((Array.isArray(input.userIds) ? input.userIds : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
    if (!userIds.length) errors.push('Select at least one customer.');
    else if (userIds.length > LIMITS.selectedUsers) errors.push(`At most ${LIMITS.selectedUsers} customers can be selected; use "All customers" instead.`);
  }

  return { errors, value: { title, body, imageUrl, link, target, userIds } };
};

export const campaignStatus = ({ attempted, success, failure, disabled }) => {
  if (!attempted) return 'sent';            // nobody has the app with a token: in-app list only
  if (disabled) return 'failed';
  if (!failure) return 'sent';
  return success ? 'partial' : 'failed';
};

const recipientsWhere = (target, userIds) => ({
  role: 'customer',
  isActive: true,
  ...(target === 'selected' ? { id: { [Op.in]: userIds } } : {}),
});

const CAMPAIGN_STATUSES = ['sending', 'sent', 'partial', 'failed'];
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
// A YYYY-MM-DD day in the shop's timezone (noon UTC of that date is the same calendar day in India)
const shopDay = (ymd) => (DATE_ONLY.test(ymd) && !Number.isNaN(Date.parse(`${ymd}T12:00:00Z`)) ? new Date(`${ymd}T12:00:00Z`) : null);

/** Filters of the "Sent notifications" list: ?search= &status= &target= &dateFrom= &dateTo= (YYYY-MM-DD, shop days) */
export const campaignListWhere = (query = {}) => {
  const and = [];
  const search = String(query.search ?? '').trim().slice(0, 100);
  if (search) {
    const like = { [Op.like]: `%${search.replace(/[\\%_]/g, (ch) => '\\' + ch)}%` };
    and.push({ [Op.or]: [{ title: like }, { body: like }] });
  }
  if (CAMPAIGN_STATUSES.includes(query.status)) and.push({ status: query.status });
  if (query.target === 'all' || query.target === 'selected') and.push({ target: query.target });
  const from = shopDay(String(query.dateFrom ?? ''));
  const to = shopDay(String(query.dateTo ?? ''));
  if (from) and.push({ created_at: { [Op.gte]: startOfShopDay(from) } });
  if (to) and.push({ created_at: { [Op.lte]: endOfShopDay(to) } });
  return and.length ? { [Op.and]: and } : {};
};

/**
 * @desc    Sent push notifications (newest first, filtered) + how many customers can receive push
 * @route   GET /api/admin/push-notifications?page=&limit=&search=&status=&target=&dateFrom=&dateTo=
 * @access  Admin (notifications.send)
 */
export const listPushCampaigns = async (req, res) => {
  try {
    const { page, limit, offset } = getAdminPagination(req.query, 20);
    const where = campaignListWhere(req.query);
    const [{ count, rows }, customers, withToken, messaging] = await Promise.all([
      PushCampaign.findAndCountAll({
        where,
        order: [['created_at', 'DESC'], ['id', 'DESC']],
        limit, offset,
        include: [{ model: User, as: 'sender', attributes: ['id', 'name'] }],
      }),
      User.count({ where: { role: 'customer', isActive: true } }),
      User.count({ where: { role: 'customer', isActive: true, fcmToken: { [Op.ne]: null } } }),
      getMessaging(),
    ]);

    res.status(200).json({
      success: true,
      data: {
        campaigns: rows,
        pagination: { currentPage: page, totalPages: Math.max(1, Math.ceil(count / limit)), totalItems: count, itemsPerPage: limit },
        reach: { customers, withToken, pushConfigured: !!messaging },
      },
    });
  } catch (error) {
    console.error('List push campaigns error:', error);
    res.status(500).json({ success: false, message: 'Server error while loading push notifications' });
  }
};

/**
 * @desc    Send a custom notification to all customers or to selected customers
 * @route   POST /api/admin/push-notifications
 * @body    { title, body, imageUrl?, link?, target: 'all'|'selected', userIds?: number[] }
 * @access  Admin (notifications.send)
 */
export const sendPushCampaign = async (req, res) => {
  try {
    const { errors, value } = validateCampaign(req.body);
    if (errors.length) return res.status(400).json({ success: false, message: errors.join(' '), errors });
    const { title, body, imageUrl, link, target, userIds } = value;

    if (imageUrl && PUSH_IMAGE_PATH.test(imageUrl)) {
      const file = resolveUploadPath(imageUrl);
      if (!file || !fs.existsSync(file)) {
        return res.status(400).json({ success: false, message: 'The uploaded picture was not found on the server. Please upload it again.' });
      }
    }
    // What the phone loads (null when an uploaded picture cannot be reached: APP_URL is not a public https address)
    const phoneImageUrl = toPublicImageUrl(imageUrl);

    const users = await User.findAll({ where: recipientsWhere(target, userIds), attributes: ['id', 'fcmToken'], raw: true });
    if (!users.length) {
      return res.status(400).json({ success: false, message: 'No active customers match this target.' });
    }

    const campaign = await PushCampaign.create({
      title, body, imageUrl, link, target,
      targetUserIds: target === 'selected' ? users.map((u) => u.id) : null,
      totalUsers: users.length,
      status: 'sending',
      sentBy: req.user?.id ?? null,
    });

    // 1. In-app notification list for every targeted customer
    const data = { campaignId: campaign.id, ...(link ? { link } : {}), ...(phoneImageUrl ? { imageUrl: phoneImageUrl } : {}) };
    for (let i = 0; i < users.length; i += NOTIFICATION_INSERT_BATCH) {
      await Notification.bulkCreate(
        users.slice(i, i + NOTIFICATION_INSERT_BATCH).map((u) => ({ userId: u.id, type: 'custom', title, body, data })),
        { validate: false }
      );
    }

    // 2. Phone alert through Firebase Cloud Messaging
    const tokens = users.map((u) => u.fcmToken).filter(isLikelyFcmToken);
    const result = await sendToTokens(tokens, { title, body, imageUrl: phoneImageUrl, data: { type: 'custom', ...data } });
    const status = campaignStatus(result);

    await campaign.update({
      tokenCount: result.attempted,
      successCount: result.success,
      failureCount: result.failure,
      status,
      errorMessage: result.disabled ? 'Firebase is not configured on the server: saved to the in-app list only.' : null,
    });

    setAuditDetails(res, { entityId: campaign.id, details: { target, totalUsers: users.length, tokens: result.attempted, success: result.success, failure: result.failure } });

    const pushText = result.disabled
      ? 'push is not configured on the server, so only the in-app list got it'
      : `push delivered to ${result.success} of ${result.attempted} device(s)`;
    const imageNote = imageUrl && !phoneImageUrl
      ? ' The picture was left out: APP_URL is not a public https address, so phones cannot load it.'
      : '';
    res.status(201).json({
      success: true,
      message: `Notification saved for ${users.length} customer(s); ${pushText}.${imageNote}`,
      data: campaign,
    });
  } catch (error) {
    console.error('Send push campaign error:', error);
    res.status(500).json({ success: false, message: 'Server error while sending the notification' });
  }
};

/**
 * @desc    Upload the picture of a push notification (JPG/PNG, at most PUSH_IMAGE_MAX_MB)
 * @route   POST /api/admin/push-notifications/image   (multipart, field "image")
 * @access  Admin (notifications.send)
 * Runs after uploadPushImage + processUploadedFiles (content check + re-encode). Any 400 here removes the file again.
 */
export const uploadPushImageHandler = async (req, res) => {
  try {
    const file = req.uploadedFiles?.[0];
    if (!file) return res.status(400).json({ success: false, message: 'Choose a JPG or PNG image to upload.' });

    const full = resolveUploadPath(file.url);
    if (!full || !PUSH_IMAGE_PATH.test(file.url)) {
      return res.status(400).json({ success: false, message: 'Only JPG or PNG images can be used in a push notification.' });
    }
    const head = Buffer.alloc(16);
    const fd = await fs.promises.open(full, 'r');
    try { await fd.read(head, 0, 16, 0); } finally { await fd.close(); }
    const type = detectImageType(head);
    if (type !== 'jpeg' && type !== 'png') {
      return res.status(400).json({ success: false, message: 'Only JPG or PNG images can be used in a push notification.' });
    }
    // Checked again after the re-encode, which can make a PNG a little bigger
    const { size } = await fs.promises.stat(full);
    if (size > PUSH_IMAGE_MAX_BYTES) {
      return res.status(400).json({ success: false, message: `Image is too large. Maximum size is ${PUSH_IMAGE_MAX_MB} MB.` });
    }
    const meta = await sharp(full).metadata();

    const publicUrl = toPublicImageUrl(file.url);
    res.status(201).json({
      success: true,
      message: 'Image uploaded',
      data: {
        url: file.url,
        publicUrl,
        phoneReady: Boolean(publicUrl),
        size,
        type,
        width: meta.width || null,
        height: meta.height || null,
      },
    });
  } catch (error) {
    console.error('Upload push image error:', error);
    res.status(500).json({ success: false, message: 'Server error while uploading the image' });
  }
};

/**
 * @desc    Remove an uploaded push picture that was not sent (admin removed or replaced it in the form)
 * @route   DELETE /api/admin/push-notifications/image   body { url: "/uploads/push/<file>" }
 * @access  Admin (notifications.send)
 * A picture that a sent notification uses is kept.
 */
export const deletePushImage = async (req, res) => {
  const url = String(req.body?.url ?? '').trim();
  if (!PUSH_IMAGE_PATH.test(url)) {
    return res.status(400).json({ success: false, message: 'Not an uploaded push notification picture.' });
  }
  await discardUnusedUploads([{ url }]); // keeps the file when push_campaigns.image_url references it
  res.status(200).json({ success: true, message: 'Image removed' });
};
