import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { useFonts } from 'expo-font';
import { Stack, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import 'react-native-reanimated';
import AnimatedSplashScreen from '@/components/AnimatedSplashScreen';
import "../global.css";
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { useColorScheme } from '@/components/useColorScheme';
import { ShopInfoProvider } from '@/contexts/ShopInfoContext';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { CartProvider } from '@/contexts/CartContext';
import { WishlistProvider } from '@/contexts/WishlistContext';
import AuthModal from '@/components/AuthModal';
import ForceUpdateModal from '@/components/ForceUpdateModal';
import CouponNotificationPopup from '@/components/coupon/CouponNotificationPopup';
import { NetworkProvider, NetworkBanner } from '@/contexts/NetworkContext';
import { FestivalThemeProvider } from '@/contexts/FestivalThemeContext';
import FestivalIntroOverlay from '@/components/festival/FestivalIntroOverlay';
import { registerForPushNotificationsAsync, onPushTokenChange, openNotificationTarget } from '@/services/notifications';
import api from '@/services/api';
import { tokenStorage } from '@/services/secureStorage';

const queryClient = new QueryClient();

export {
  // Catch any errors thrown by the Layout component.
  ErrorBoundary,
} from 'expo-router';

export const unstable_settings = {
  // Ensure that reloading on `/modal` keeps a back button present.
  anchor: '(tabs)', // `initialRouteName` is deprecated in expo-router 58
};

export default function RootLayout() {
  const [loaded, error] = useFonts({
    'PlayfairDisplay-Regular': 'https://fonts.gstatic.com/s/playfairdisplay/v30/nuFvD-vYSZ2xE223kBvXODAfVQDQBu4Wv0dxNNKM4uo7.ttf',
    'PlayfairDisplay-Bold': 'https://fonts.gstatic.com/s/playfairdisplay/v30/nuF5D-vYSZ2xE223kBvRP37sSyX4NGb0CVMNCA8Qbebqy7Y.ttf',
    'DMSans-Regular': 'https://fonts.gstatic.com/s/dmsans/v15/rP2Fp2ywgo0jOc9638n2.ttf',
    'DMSans-Medium': 'https://fonts.gstatic.com/s/dmsans/v15/rP2tP2ywgo0jOc9635nOWtPM.ttf',
    'DMSans-Bold': 'https://fonts.gstatic.com/s/dmsans/v15/rP2Cp2ywgo0jOc9635ucKV_F.ttf',
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
  });
  const [isSplashFinished, setIsSplashFinished] = useState(false);

  // Immediately hide native default splash screen on launch so animated splash takes over
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  useEffect(() => {
    if (error) {
      console.warn('Failed to load fonts dynamically, falling back to system fonts:', error);
    }
  }, [error]);

  if (!loaded && !error) {
    return <AnimatedSplashScreen showLoader={false} onFinish={() => setIsSplashFinished(true)} />;
  }

  return (
    <QueryClientProvider client={queryClient}>
      <NetworkProvider>
        <AuthProvider>
          <ShopInfoProvider>
          <FestivalThemeProvider appReady={isSplashFinished}>
            <CartProvider>
              <WishlistProvider>
                <View style={{ flex: 1 }}>
                  <NetworkBanner />
                  <RootLayoutNav />
                  <AuthWrapper isSplashFinished={isSplashFinished} />
                  <CouponNotificationPopup />
                  <FestivalIntroOverlay />
                  {isSplashFinished && <ForceUpdateModal />}
                  {!isSplashFinished && (
                    <AnimatedSplashScreen onFinish={() => setIsSplashFinished(true)} />
                  )}
                </View>
              </WishlistProvider>
            </CartProvider>
          </FestivalThemeProvider>
          </ShopInfoProvider>
        </AuthProvider>
      </NetworkProvider>
    </QueryClientProvider>
  );
}

function AuthWrapper({ isSplashFinished }: { isSplashFinished: boolean }) {
  const { user, loading, authModalVisible: showModal, openAuthModal, closeAuthModal } = useAuth();

  useEffect(() => {
    // If splash screen is done and we have no user, show the mandatory auth modal
    if (isSplashFinished && !loading && !user) {
      openAuthModal();
    }
  }, [isSplashFinished, loading, !!user]);

  // Push notifications (Firebase Cloud Messaging): send this phone's FCM token to the backend, and again whenever it changes
  useEffect(() => {
    if (!user || !isSplashFinished) return undefined;
    let cancelled = false;

    const sendToken = async (fcmToken: string | null) => {
      if (!fcmToken || cancelled) return;
      try {
        // Read auth token directly from storage to avoid race condition
        const authToken = await tokenStorage.get(); // SEC-022: secure storage
        if (!authToken) return;
        await api.post('/users/push-token', { fcmToken }, {
          headers: { Authorization: `Bearer ${authToken}` }
        });
        console.log('✅ Push token saved to backend successfully');
      } catch (err) {
        console.error('Failed to save push token to backend:', err);
      }
    };

    registerForPushNotificationsAsync().then(sendToken).catch(() => {});
    const unsubscribe = onPushTokenChange((token) => { sendToken(token); });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [isSplashFinished, !!user]);

  // Pass closeAuthModal to onClose so the modal stays open through 
  // the celebration step until the user clicks "Start Shopping"
  return <AuthModal visible={showModal} onClose={closeAuthModal} />;
}

function RootLayoutNav() {
  const colorScheme = useColorScheme();

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <PushNotificationHandler />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="modal" options={{ presentation: 'modal', headerShown: true }} />
      </Stack>
    </ThemeProvider>
  );
}

function PushNotificationHandler() {
  const lastNotificationResponse = Notifications.useLastNotificationResponse();
  const router = useRouter();

  useEffect(() => {
    if (
      lastNotificationResponse &&
      lastNotificationResponse.notification.request.content.data &&
      lastNotificationResponse.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER
    ) {
      const data = lastNotificationResponse.notification.request.content.data;
      openNotificationTarget(router, data as Record<string, any>);
    }
  }, [lastNotificationResponse, router]);

  return null;
}
