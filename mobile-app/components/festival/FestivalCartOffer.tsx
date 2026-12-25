import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useRouter } from 'expo-router';
import { useFestivalTheme } from '@/contexts/FestivalThemeContext';
import { openNotificationTarget } from '@/services/notifications';
import FestiveLottie from './FestiveLottie';
import { formatRupees, slotAnimation, tintFilters, withAlpha, hasAnimation } from './festivalUtils';

const PAGE_BG = '#FAF9F6'; // cart screen background (the ticket notches are cut in this colour)

/**
 * Cart: a festival "ticket" - animated gift on the stub, perforated edge, the festival message and (when the admin set a goal)
 * a progress bar to that amount. Reaching the goal plays a confetti burst once.
 */
export default function FestivalCartOffer({ subtotal }: { subtotal: number }) {
  const theme = useFestivalTheme('cart');
  const filters = useMemo(() => (theme ? tintFilters(theme.colors, theme.colors.background) : []), [theme]);
  const goal = theme?.cartGoalAmount || 0;
  const reached = goal > 0 && subtotal >= goal;
  const pct = goal > 0 ? Math.min(1, subtotal / goal) : 0;

  const progress = useSharedValue(0);
  useEffect(() => { progress.value = withTiming(pct, { duration: 700 }); }, [pct, progress]);
  const barStyle = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));

  // confetti only when the goal is crossed while the cart is open (not every time the screen renders)
  const wasReached = useRef(reached);
  const [celebrate, setCelebrate] = useState(false);
  useEffect(() => {
    if (reached && !wasReached.current) setCelebrate(true);
    wasReached.current = reached;
  }, [reached]);

  if (!theme) return null;
  const { colors } = theme;
  const gift = slotAnimation(theme, 'cart');

  return (
    <Animated.View entering={FadeInDown.duration(450)} style={[styles.ticket, { borderColor: withAlpha(colors.primary, 0.35) }]}>
      <View style={[styles.stub, { backgroundColor: colors.background }]}>
        {hasAnimation(theme, 'cart')
          ? <FestiveLottie name={gift.name} url={gift.url} style={styles.gift} colorFilters={filters} />
          : <Text style={styles.emoji}>{theme.emoji}</Text>}
      </View>

      <View style={styles.perforation}>
        <View style={[styles.notch, styles.notchTop, { borderColor: withAlpha(colors.primary, 0.35) }]} />
        <View style={[styles.dashes, { borderColor: withAlpha(colors.primary, 0.45) }]} />
        <View style={[styles.notch, styles.notchBottom, { borderColor: withAlpha(colors.primary, 0.35) }]} />
      </View>

      <View style={styles.body}>
        <Text style={[styles.greeting, { color: colors.primary }]} numberOfLines={1}>{theme.emoji} {theme.greeting || theme.name}</Text>
        <Text style={styles.message} numberOfLines={3}>{theme.cartMessage || theme.headline || theme.name}</Text>
        {goal > 0 && (
          <View style={{ marginTop: 8 }}>
            <View style={[styles.track, { backgroundColor: withAlpha(colors.primary, 0.12) }]}>
              <Animated.View style={[styles.fill, barStyle]}>
                <LinearGradient colors={[colors.primary, colors.secondary]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
              </Animated.View>
            </View>
            <Text style={[styles.goalText, reached && { color: '#059669' }]} numberOfLines={1}>
              {reached ? `🎉 You reached ${formatRupees(goal)}!` : `Add ${formatRupees(goal - subtotal)} more to reach ${formatRupees(goal)}`}
            </Text>
          </View>
        )}
      </View>

      {celebrate && (
        <FestiveLottie name="confetti" loop={false} resizeMode="cover" style={StyleSheet.absoluteFill} onFinish={() => setCelebrate(false)} />
      )}
    </Animated.View>
  );
}

/** Empty cart: the festival animation and greeting above the usual "Your cart is empty" text */
export function FestivalCartEmpty() {
  const theme = useFestivalTheme('cart');
  const router = useRouter();
  const filters = useMemo(() => (theme ? tintFilters(theme.colors, theme.colors.background) : []), [theme]);
  if (!theme) return null;
  const gift = slotAnimation(theme, 'cart');
  return (
    <Pressable onPress={() => openNotificationTarget(router, { link: theme.ctaLink || '/deals' })} style={[styles.empty, { backgroundColor: theme.colors.background, borderColor: withAlpha(theme.colors.primary, 0.25) }]}>
      {hasAnimation(theme, 'cart') && <FestiveLottie name={gift.name} url={gift.url} style={styles.emptyAnim} colorFilters={filters} />}
      <Text style={[styles.emptyGreeting, { color: theme.colors.primary }]} numberOfLines={2}>{theme.greeting || theme.name}</Text>
      {!!theme.offerText && <Text style={[styles.emptyOffer, { color: theme.colors.text }]}>{theme.offerText} · {theme.ctaText || 'Shop Now'} →</Text>}
    </Pressable>
  );
}

const NOTCH = 18;
const styles = StyleSheet.create({
  ticket: { flexDirection: 'row', backgroundColor: '#FFFFFF', borderRadius: 18, borderWidth: 1.5, marginBottom: 16, overflow: 'hidden', minHeight: 104 },
  stub: { width: 92, alignItems: 'center', justifyContent: 'center' },
  gift: { width: 86, height: 86 },
  emoji: { fontSize: 36 },
  perforation: { width: NOTCH / 2, alignItems: 'center' },
  dashes: { flex: 1, width: 0, borderLeftWidth: 1.5, borderStyle: 'dashed', marginVertical: NOTCH / 2 },
  notch: { position: 'absolute', width: NOTCH, height: NOTCH, borderRadius: NOTCH / 2, backgroundColor: PAGE_BG, borderWidth: 1.5, left: -NOTCH / 4 },
  notchTop: { top: -NOTCH / 2 },
  notchBottom: { bottom: -NOTCH / 2 },
  body: { flex: 1, paddingVertical: 12, paddingRight: 14, paddingLeft: 6, justifyContent: 'center' },
  greeting: { fontSize: 12, fontWeight: '900' },
  message: { fontSize: 13, color: '#1F2937', fontWeight: '600', marginTop: 3, lineHeight: 18 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4, overflow: 'hidden' },
  goalText: { fontSize: 11, color: '#6B7280', fontWeight: '700', marginTop: 5 },
  empty: { alignItems: 'center', borderRadius: 20, borderWidth: 1, paddingHorizontal: 16, paddingBottom: 14, marginBottom: 20, width: 260 },
  emptyAnim: { width: 140, height: 140 },
  emptyGreeting: { fontSize: 16, fontWeight: '900', textAlign: 'center' },
  emptyOffer: { fontSize: 12, fontWeight: '700', marginTop: 4, textAlign: 'center' },
});
