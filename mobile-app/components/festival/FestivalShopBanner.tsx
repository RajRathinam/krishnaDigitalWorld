import React, { useMemo } from 'react';
import { View, Text, Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useRouter } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useFestivalTheme } from '@/contexts/FestivalThemeContext';
import { openNotificationTarget } from '@/services/notifications';
import { ANIMATION_ASPECT } from '@/constants/festivalAnimations';
import FestiveLottie from './FestiveLottie';
import { readableOn, readableColor, slotAnimation, tintFilters, withAlpha, hasAnimation } from './festivalUtils';

/**
 * Shop: a garland (thoranam / string lights) hanging over a solid ribbon with a round animated badge and the offer in big letters.
 * Shown at the top of the product grid (scrolls away with it).
 */
export default function FestivalShopBanner() {
  const theme = useFestivalTheme('shop');
  const router = useRouter();
  const { width } = useWindowDimensions();
  const filtersDark = useMemo(() => (theme ? tintFilters(theme.colors, theme.colors.primary) : []), [theme]);
  const filtersBadge = useMemo(() => (theme ? tintFilters(theme.colors, '#FFFFFF') : []), [theme]);
  if (!theme) return null;

  const { colors } = theme;
  const fg = readableOn(colors.primary);
  const icon = slotAnimation(theme, 'shop');
  const garland = slotAnimation(theme, 'garland');
  const showGarland = hasAnimation(theme, 'garland');
  const garlandW = width - 24;
  const garlandH = Math.round(garlandW / (ANIMATION_ASPECT[garland.name] || 400 / 70));
  const open = () => openNotificationTarget(router, { link: theme.ctaLink || '/deals' });

  return (
    <Animated.View entering={FadeIn.duration(400)} style={[styles.wrap, { paddingTop: showGarland ? Math.min(garlandH * 0.32, 22) : 0 }]}>
      <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`${theme.offerText || ''} ${theme.headline || theme.name}`}>
        <View style={[styles.ribbon, { backgroundColor: colors.primary, borderColor: colors.accent, paddingTop: showGarland ? 30 : 10 }]}>
          {/* diagonal stripes */}
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <View key={i} style={[styles.stripe, { left: 70 + i * 52, backgroundColor: withAlpha('#FFFFFF', 0.06) }]} />
          ))}
          <View style={[styles.badge, { borderColor: colors.accent }]}>
            {hasAnimation(theme, 'shop')
              ? <FestiveLottie name={icon.name} url={icon.url} style={styles.badgeAnim} colorFilters={filtersBadge} />
              : <Text style={styles.emoji}>{theme.emoji}</Text>}
          </View>
          <View style={styles.text}>
            <Text style={[styles.small, { color: fg }]} numberOfLines={1}>{theme.greeting || theme.name}</Text>
            <Text style={[styles.offer, { color: readableColor(colors.primary, [colors.accent, colors.secondary]) }]} numberOfLines={1}>{theme.offerText || theme.headline || theme.name}</Text>
            {!!theme.offerText && !!theme.headline && <Text style={[styles.sub, { color: fg }]} numberOfLines={1}>{theme.headline}</Text>}
          </View>
          <View style={[styles.go, { backgroundColor: colors.accent }]}>
            <ChevronRight size={18} color={readableOn(colors.accent, colors.text)} strokeWidth={3} />
          </View>
        </View>
      </Pressable>
      {showGarland && (
        <FestiveLottie name={garland.name} url={garland.url} style={[styles.garland, { width: garlandW, height: garlandH }]} colorFilters={filtersDark} />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 12 }, // the product list already has 12 px padding
  ribbon: { flexDirection: 'row', alignItems: 'center', borderRadius: 18, borderWidth: 2, paddingHorizontal: 10, paddingVertical: 10, overflow: 'hidden' },
  stripe: { position: 'absolute', top: -20, bottom: -20, width: 18, transform: [{ rotate: '20deg' }] },
  badge: { width: 62, height: 62, borderRadius: 31, backgroundColor: '#FFFFFF', borderWidth: 2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  badgeAnim: { width: 58, height: 58 },
  emoji: { fontSize: 28 },
  text: { flex: 1, marginHorizontal: 12 },
  small: { fontSize: 11, fontWeight: '700', opacity: 0.9 },
  offer: { fontSize: 20, fontWeight: '900', marginTop: 1, textShadowColor: 'rgba(0,0,0,0.25)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
  sub: { fontSize: 11, marginTop: 1, opacity: 0.85 },
  go: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  garland: { position: 'absolute', top: 0, left: 0 },
});
