import React, { useEffect, useMemo, useState } from 'react';
import { Modal, View, Text, Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { X } from 'lucide-react-native';
import { useFestivalTheme, useFestivalAppReady } from '@/contexts/FestivalThemeContext';
import { useAuth } from '@/contexts/AuthContext';
import { openNotificationTarget } from '@/services/notifications';
import { FestiveLottieStatic } from './FestiveLottie';
import { readableOn, readableColor, slotAnimation, tintFilters, hasAnimation, STRIP_ANIMATIONS } from './festivalUtils';

const AUTO_CLOSE_MS = 8000;
const SHOW_DELAY_MS = 1200;
const seenKey = (id: number, start: string | null) => `festival_intro_seen:${id}:${start || 'open'}`;

/**
 * Welcome pop-up: once per festival (per run of its dates), after the splash screen and only for a signed-in customer
 * (the sign-in sheet is shown otherwise). Closes by itself after a few seconds.
 */
export default function FestivalIntroOverlay() {
  const theme = useFestivalTheme('intro');
  const appReady = useFestivalAppReady();
  const { user } = useAuth();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const [visible, setVisible] = useState(false);
  const filters = useMemo(() => (theme ? tintFilters(theme.colors, '#000000') : []), [theme]);

  useEffect(() => {
    if (!theme || !appReady || !user) return undefined;
    let cancelled = false;
    const key = seenKey(theme.id, theme.startDate);
    const timer = setTimeout(async () => {
      try {
        if (await AsyncStorage.getItem(key)) return;
        if (cancelled) return;
        await AsyncStorage.setItem(key, '1');
        setVisible(true);
      } catch { /* storage unavailable: skip the pop-up */ }
    }, SHOW_DELAY_MS);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [theme?.id, theme?.startDate, appReady, !!user]);

  useEffect(() => {
    if (!visible) return undefined;
    const t = setTimeout(() => setVisible(false), AUTO_CLOSE_MS);
    return () => clearTimeout(t);
  }, [visible]);

  if (!theme || !visible) return null;
  const { colors } = theme;
  const main = slotAnimation(theme, 'intro');
  const ambient = slotAnimation(theme, 'ambient');
  const size = Math.min(width * 0.8, 320);
  const close = () => setVisible(false);
  const shop = () => { setVisible(false); openNotificationTarget(router, { link: theme.ctaLink || '/deals' }); };

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Close">
        {hasAnimation(theme, 'ambient') && (ambient.url || !STRIP_ANIMATIONS.includes(ambient.name)) && (
          <FestiveLottieStatic name={ambient.name} url={ambient.url} resizeMode="cover" style={[StyleSheet.absoluteFill, { opacity: 0.55 }]} colorFilters={filters} />
        )}
        <Animated.View entering={ZoomIn.springify().damping(14)} style={styles.center}>
          {hasAnimation(theme, 'intro')
            ? <FestiveLottieStatic name={main.name} url={main.url} style={{ width: size, height: size }} colorFilters={filters} />
            : <Text style={styles.emoji}>{theme.emoji}</Text>}
          <Animated.View entering={FadeIn.delay(250)} style={styles.texts}>
            {!!theme.greeting && <Text style={[styles.greeting, { color: readableColor('#1A1A1A', [colors.accent, colors.secondary], 4.5) }]}>{theme.greeting}</Text>}
            <Text style={styles.headline}>{theme.headline || theme.name}</Text>
            {!!theme.offerText && <Text style={styles.offer}>{theme.offerText}</Text>}
            <Pressable onPress={shop} style={[styles.cta, { backgroundColor: colors.accent }]} accessibilityRole="button">
              <Text style={[styles.ctaText, { color: readableOn(colors.accent, colors.text) }]}>{theme.ctaText || 'Shop Now'} →</Text>
            </Pressable>
          </Animated.View>
        </Animated.View>
        <Pressable onPress={close} style={styles.close} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
          <X size={22} color="#FFFFFF" />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.78)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  center: { alignItems: 'center' },
  emoji: { fontSize: 96, marginBottom: 12 },
  texts: { alignItems: 'center', marginTop: -10 },
  greeting: { fontSize: 24, fontWeight: '900', textAlign: 'center', lineHeight: 34 },
  headline: { fontSize: 16, fontWeight: '700', color: '#FFFFFF', textAlign: 'center', marginTop: 6 },
  offer: { fontSize: 28, fontWeight: '900', color: '#FFFFFF', marginTop: 4 },
  cta: { marginTop: 18, borderRadius: 999, paddingHorizontal: 28, paddingVertical: 12 },
  ctaText: { fontSize: 15, fontWeight: '900' },
  close: { position: 'absolute', top: 52, right: 20, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
});
