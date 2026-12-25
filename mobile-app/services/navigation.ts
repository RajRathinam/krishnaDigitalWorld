import { router, type Href } from 'expo-router';

/**
 * Go back if there is a screen to go back to, otherwise go to `fallback`.
 *
 * A plain router.back() does nothing (and logs "GO_BACK was not handled") when the
 * screen was opened with no history: after a reload, from a push notification or
 * deep link, or on a tab screen.
 */
export function goBack(fallback: Href = '/(tabs)') {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace(fallback);
  }
}
