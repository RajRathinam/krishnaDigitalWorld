/**
 * Firebase Admin (FCM) for mobile push notifications. Replaces the Expo push service.
 *
 * Credentials: a Firebase service-account key (Firebase console > Project settings > Service accounts > Generate new private key).
 * Give it with ONE of these .env values (never commit the key itself):
 *   FIREBASE_SERVICE_ACCOUNT_PATH=./config/firebase-service-account.json   (path, relative to backend/)
 *   FIREBASE_SERVICE_ACCOUNT_BASE64=<base64 of the whole JSON file>         (for hosts without a file system you can write to)
 * With neither set, backend/config/firebase-service-account.json is used when it exists.
 *
 * When no key is configured (or firebase-admin is not installed yet) push is switched off with one warning: the in-app
 * notification list still works, only the phone alert is skipped.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const DEFAULT_KEY_FILE = path.join(backendDir, 'config', 'firebase-service-account.json');
const RETRY_AFTER_MS = 60 * 1000; // when push is off, look for the key / package again after a minute (no restart needed)

let messagingPromise = null;
let failedAt = 0;
let warned = false;

const warnOnce = (msg) => {
  if (warned) return;
  warned = true;
  console.warn(`⚠️  Push notifications disabled: ${msg}`);
};

export const readServiceAccount = (env = process.env) => {
  if (env.FIREBASE_SERVICE_ACCOUNT_BASE64) {
    return JSON.parse(Buffer.from(env.FIREBASE_SERVICE_ACCOUNT_BASE64, 'base64').toString('utf8'));
  }
  if (env.FIREBASE_SERVICE_ACCOUNT_PATH) {
    const file = path.resolve(backendDir, env.FIREBASE_SERVICE_ACCOUNT_PATH);
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  }
  if (fs.existsSync(DEFAULT_KEY_FILE)) return JSON.parse(fs.readFileSync(DEFAULT_KEY_FILE, 'utf8'));
  return null;
};

const init = async () => {
  let serviceAccount;
  try {
    serviceAccount = readServiceAccount();
  } catch (error) {
    warnOnce(`could not read the Firebase service account (${error.message}).`);
    return null;
  }
  if (!serviceAccount) {
    warnOnce('put the Firebase service-account key at backend/config/firebase-service-account.json (or set FIREBASE_SERVICE_ACCOUNT_PATH / FIREBASE_SERVICE_ACCOUNT_BASE64 in .env).');
    return null;
  }

  let admin;
  try {
    admin = (await import('firebase-admin')).default;
  } catch {
    warnOnce('the firebase-admin package is not installed (run npm install in backend/).');
    return null;
  }

  const app = admin.apps.length ? admin.app() : admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
  console.log(`✅ Firebase Cloud Messaging ready (project ${serviceAccount.project_id})`);
  return admin.messaging(app);
};

/** Firebase Messaging instance, or null when push is not configured. */
export const getMessaging = async () => {
  if (failedAt && Date.now() - failedAt > RETRY_AFTER_MS) { messagingPromise = null; failedAt = 0; }
  if (!messagingPromise) {
    messagingPromise = init().catch((error) => {
      warnOnce(`Firebase could not start (${error.message}).`);
      return null;
    });
  }
  const messaging = await messagingPromise;
  if (!messaging && !failedAt) failedAt = Date.now();
  return messaging;
};

/** Tests only. */
export const __setMessagingForTests = (messaging) => { messagingPromise = Promise.resolve(messaging); failedAt = 0; warned = false; };
