// SEC-022: the login token (JWT) lives in the platform's secure storage (Android Keystore / iOS Keychain through expo-secure-store),
// not in AsyncStorage, which is a plain file that device backups and root/ADB access can read.
//
// - A token that an older app version saved in AsyncStorage is moved over the first time it is read.
// - If secure storage is not available (for example an old build without the native module) the code falls back to AsyncStorage,
//   so the app keeps working instead of logging everybody out.
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'authToken';

export const tokenStorage = {
  async get() {
    try {
      const secure = await SecureStore.getItemAsync(KEY);
      if (secure) return secure;
    } catch {
      // secure storage unavailable: use the fallback below
    }
    const legacy = await AsyncStorage.getItem(KEY);
    if (legacy) {
      try {
        await SecureStore.setItemAsync(KEY, legacy); // migrate once
        await AsyncStorage.removeItem(KEY);
      } catch {
        // keep the legacy copy when migration is not possible
      }
    }
    return legacy || null;
  },

  async set(token) {
    try {
      await SecureStore.setItemAsync(KEY, String(token));
      await AsyncStorage.removeItem(KEY); // never keep a second plain copy
    } catch {
      await AsyncStorage.setItem(KEY, String(token));
    }
  },

  async remove() {
    try {
      await SecureStore.deleteItemAsync(KEY);
    } catch {
      // ignore
    }
    await AsyncStorage.removeItem(KEY);
  },
};
