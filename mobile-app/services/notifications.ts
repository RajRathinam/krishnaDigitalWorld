import { isRunningInExpoGo } from 'expo';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Linking, Platform } from 'react-native';

/**
 * Push notifications through Firebase Cloud Messaging (FCM) directly: the Expo push service is no longer used.
 * expo-notifications is only used on the phone for the permission prompt, the Android channel, showing alerts while
 * the app is open, and tap handling. The token sent to the backend is the native FCM device token.
 * Needs google-services.json (app.json > android.googleServicesFile).
 */

/** Expo Go (SDK 53+) has no remote push on Android: expo-notifications throws there, so push is skipped. Use a dev build to test push. */
export const isExpoGo = isRunningInExpoGo(); // same check expo-notifications uses before throwing

// Configure how notifications behave when the app is in foreground
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

/** Returns the FCM device token, or null when push is not possible (no permission, emulator, iOS for now). */
export async function registerForPushNotificationsAsync(): Promise<string | null> {
  if (Platform.OS === 'android') {
    // Channel id 'default' is what the backend sends to (android.notification.channelId)
    await Notifications.setNotificationChannelAsync('default', {
      name: 'default',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#FF231F7C',
    });
  }

  if (isExpoGo) {
    console.log('Push notifications are not available in Expo Go: use a development build');
    return null;
  }

  if (!Device.isDevice) {
    console.log('Must use physical device for Push Notifications');
    return null;
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;
  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== 'granted') {
    console.log('Permission not granted for push notifications!');
    return null;
  }

  // On iOS the device token is an APNs token, not an FCM token: the backend cannot use it yet (the app ships on Android only)
  if (Platform.OS !== 'android') return null;

  try {
    const { data } = await Notifications.getDevicePushTokenAsync();
    console.log('✅ FCM device token obtained'); // SEC-022: the token itself is not logged
    return typeof data === 'string' ? data : null;
  } catch (e) {
    console.error('❌ Error getting FCM device token (is google-services.json configured?):', e);
    return null;
  }
}

/** Calls back with the new FCM token whenever Firebase rotates it. Returns an unsubscribe function. */
export function onPushTokenChange(callback: (token: string) => void): () => void {
  if (Platform.OS !== 'android' || isExpoGo) return () => {};
  const sub = Notifications.addPushTokenListener(({ data }) => {
    if (typeof data === 'string') callback(data);
  });
  return () => sub.remove();
}

type Router = { push: (href: any) => void };
const IN_APP_ROUTE = /^\/[A-Za-z0-9/_\-.~%?=&]*$/;

/**
 * Opens the screen a notification points to. Works for push payloads (all values are strings) and for rows of the
 * in-app notification list. Returns true when it navigated somewhere.
 */
export function openNotificationTarget(router: Router, data: Record<string, any> | null | undefined, type?: string): boolean {
  const d = data || {};
  const link = typeof d.link === 'string' ? d.link.trim() : '';

  if (link && IN_APP_ROUTE.test(link)) {
    router.push(link);
    return true;
  }
  if (link.startsWith('https://')) {
    Linking.openURL(link).catch(() => {});
    return true;
  }
  if (d.orderId) {
    router.push(`/account/orders/${d.orderId}`);
    return true;
  }
  if (type === 'coupon' || d.couponId) {
    router.push('/account/coupons');
    return true;
  }
  if (type === 'custom' || d.type === 'custom') {
    router.push('/account/notifications');
    return true;
  }
  return false;
}
