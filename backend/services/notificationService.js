import { Op } from 'sequelize';
import Notification from '../models/Notification.js';
import User from '../models/User.js';
import { getMessaging } from './firebaseAdmin.js';

// FCM accepts at most 500 tokens in one multicast call
export const FCM_BATCH_SIZE = 500;

// Error codes that mean "this device token is dead": the token is removed from the user so we stop sending to it
const DEAD_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

/** A native FCM registration token (not an old ExponentPushToken[...] from the Expo push service). */
export const isLikelyFcmToken = (token) =>
  typeof token === 'string' &&
  token.length >= 20 && token.length <= 4096 &&
  !token.startsWith('ExponentPushToken') && !token.startsWith('ExpoPushToken') &&
  /^[A-Za-z0-9_:\-.]+$/.test(token);

/** FCM data values must be strings. null / undefined are dropped, objects become JSON. */
export const toFcmData = (data = {}) => {
  const out = {};
  for (const [key, value] of Object.entries(data || {})) {
    if (value === null || value === undefined) continue;
    out[key] = typeof value === 'string' ? value : (typeof value === 'object' ? JSON.stringify(value) : String(value));
  }
  return out;
};

export const buildMessage = ({ title, body, data = {}, imageUrl = null }) => ({
  notification: { title, body, ...(imageUrl ? { imageUrl } : {}) },
  data: toFcmData(data),
  android: {
    priority: 'high',
    notification: {
      channelId: 'default', // created by the app (services/notifications.ts)
      sound: 'default',
      ...(imageUrl ? { imageUrl } : {}),
    },
  },
  apns: { payload: { aps: { sound: 'default' } } },
});

/** Removes dead device tokens so the next sends skip them. */
export const clearDeadTokens = async (tokens) => {
  if (!tokens.length) return 0;
  try {
    const [count] = await User.update({ fcmToken: null }, { where: { fcmToken: { [Op.in]: tokens } } });
    return count;
  } catch (error) {
    console.error('Could not clear dead push tokens:', error.message);
    return 0;
  }
};

/**
 * Send one message to many devices.
 * @returns {Promise<{ attempted:number, success:number, failure:number, deadTokens:string[], disabled:boolean }>}
 */
export const sendToTokens = async (tokens, { title, body, data = {}, imageUrl = null }) => {
  const unique = [...new Set((tokens || []).filter(isLikelyFcmToken))];
  const result = { attempted: unique.length, success: 0, failure: 0, deadTokens: [], disabled: false };
  if (!unique.length) return result;

  const messaging = await getMessaging();
  if (!messaging) {
    result.disabled = true;
    result.failure = unique.length;
    return result;
  }

  const base = buildMessage({ title, body, data, imageUrl });
  for (let i = 0; i < unique.length; i += FCM_BATCH_SIZE) {
    const batch = unique.slice(i, i + FCM_BATCH_SIZE);
    try {
      const response = await messaging.sendEachForMulticast({ ...base, tokens: batch });
      result.success += response.successCount;
      result.failure += response.failureCount;
      response.responses.forEach((r, idx) => {
        if (!r.success && DEAD_TOKEN_CODES.has(r.error?.code)) result.deadTokens.push(batch[idx]);
      });
    } catch (error) {
      console.error('FCM multicast error:', error.message);
      result.failure += batch.length;
    }
  }

  if (result.deadTokens.length) await clearDeadTokens(result.deadTokens);
  return result;
};

/**
 * Send a push notification to one device.
 * @param {string} pushToken - the user's FCM device token (users.fcm_token)
 */
export const sendPushNotification = async (pushToken, title, body, data = {}, imageUrl = null) => {
  if (!isLikelyFcmToken(pushToken)) return false;
  const r = await sendToTokens([pushToken], { title, body, data, imageUrl });
  if (r.success) console.log('✅ Push notification sent');
  else if (!r.disabled) console.error('❌ Push notification failed');
  return r.success > 0;
};

/**
 * Notify a user: persists the notification so it shows in their in-app
 * notifications list, and also sends a push alert if they have a device token.
 * @param {object} params
 * @param {number} params.userId
 * @param {'order_shipped'|'order_delivered'|'order_status'|'coupon'|'custom'} params.type
 * @param {string} params.title
 * @param {string} params.body
 * @param {object} [params.data]
 * @param {string|null} [params.pushToken] - the user's fcmToken
 */
export const notifyUser = async ({ userId, type, title, body, data = {}, pushToken = null }) => {
  try {
    await Notification.create({ userId, type, title, body, data });
  } catch (error) {
    console.error('Error saving notification record:', error);
  }

  if (pushToken) {
    await sendPushNotification(pushToken, title, body, data);
  }
};
