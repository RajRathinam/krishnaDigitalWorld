import React, { useMemo } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeInUp } from 'react-native-reanimated';
import { useRouter } from 'expo-router';
import { useFestivalTheme } from '@/contexts/FestivalThemeContext';
import { useShopInfo } from '@/contexts/ShopInfoContext';
import { openNotificationTarget } from '@/services/notifications';
import FestiveLottie from './FestiveLottie';
import { readableOn, slotAnimation, tintFilters, withAlpha, hasAnimation } from './festivalUtils';

/**
 * Account: a festival greeting card addressed to the customer - gradient band with the background animation, the festival animation
 * in a round frame on the edge of the band, the Tamil greeting, the customer's name and a kolam-dot divider.
 */
export default function FestivalAccountCard({ name }: { name?: string | null }) {
  const theme = useFestivalTheme('account');
  const router = useRouter();
  const { shopInfo } = useShopInfo();
  const bandFilters = useMemo(() => (theme ? tintFilters(theme.colors, theme.colors.primary) : []), [theme]);
  const frameFilters = useMemo(() => (theme ? tintFilters(theme.colors, '#FFFFFF') : []), [theme]);
  if (!theme) return null;

  const { colors } = theme;
  const fg = readableOn(colors.primary);
  const ambient = slotAnimation(theme, 'ambient');
  const main = slotAnimation(theme, 'account');
  const firstName = (name || '').trim().split(/\s+/)[0];
  const shopName = shopInfo?.shopName || 'Sri Krishna Digital World';

  return (
    <Animated.View entering={FadeInUp.duration(500)} style={[styles.card, { backgroundColor: colors.background, borderColor: colors.primary }]}>
      <View style={[styles.inner, { borderColor: withAlpha(colors.accent, 0.9) }]}>
        <LinearGradient colors={[colors.primary, colors.secondary]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.band}>
          {hasAnimation(theme, 'ambient') && (
            <FestiveLottie name={ambient.name} url={ambient.url} resizeMode="cover" style={StyleSheet.absoluteFill} colorFilters={bandFilters} />
          )}
          <View style={[styles.badge, { backgroundColor: withAlpha('#000000', 0.18) }]}>
            <Text style={[styles.badgeText, { color: fg }]} numberOfLines={1}>{theme.emoji} {theme.tamilName || theme.name}</Text>
          </View>
        </LinearGradient>

        <View style={[styles.frame, { borderColor: colors.accent, shadowColor: colors.primary }]}>
          {hasAnimation(theme, 'account')
            ? <FestiveLottie name={main.name} url={main.url} style={styles.frameAnim} colorFilters={frameFilters} />
            : <Text style={styles.emoji}>{theme.emoji}</Text>}
        </View>

        <View style={styles.body}>
          {!!theme.greeting && <Text style={[styles.greeting, { color: colors.primary }]}>{theme.greeting}</Text>}
          <Text style={[styles.dear, { color: colors.text }]} numberOfLines={1}>
            {firstName ? `Dear ${firstName},` : 'Dear customer,'}
          </Text>
          <Text style={[styles.wish, { color: withAlpha(colors.text, 0.75) }]}>
            Warm wishes to you and your family from all of us at {shopName}.
          </Text>
          <View style={styles.dots}>
            {[0, 1, 2, 3, 4].map((i) => (
              <View key={i} style={[styles.dot, { backgroundColor: i % 2 ? colors.accent : colors.primary, width: i === 2 ? 8 : 5, height: i === 2 ? 8 : 5 }]} />
            ))}
          </View>
          <Pressable onPress={() => openNotificationTarget(router, { link: theme.ctaLink || '/deals' })} hitSlop={8}>
            <Text style={[styles.link, { color: colors.primary }]}>{theme.offerText ? `${theme.offerText} · ` : ''}{theme.ctaText || 'View offers'} →</Text>
          </Pressable>
        </View>
      </View>
    </Animated.View>
  );
}

const FRAME = 96;
const styles = StyleSheet.create({
  card: { borderRadius: 22, borderWidth: 2, padding: 4, marginBottom: 20 },
  inner: { borderRadius: 18, borderWidth: 1, overflow: 'hidden' },
  band: { height: 78, alignItems: 'flex-end', padding: 8 },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, maxWidth: '60%' },
  badgeText: { fontSize: 11, fontWeight: '800' },
  frame: {
    alignSelf: 'center', width: FRAME, height: FRAME, borderRadius: FRAME / 2, marginTop: -FRAME / 2, backgroundColor: '#FFFFFF', borderWidth: 3,
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden', elevation: 4, shadowOpacity: 0.25, shadowRadius: 6, shadowOffset: { width: 0, height: 3 },
  },
  frameAnim: { width: FRAME - 10, height: FRAME - 10 },
  emoji: { fontSize: 40 },
  body: { alignItems: 'center', paddingHorizontal: 18, paddingTop: 10, paddingBottom: 16 },
  greeting: { fontSize: 18, fontWeight: '900', textAlign: 'center', lineHeight: 26 },
  dear: { fontSize: 14, fontWeight: '700', marginTop: 8 },
  wish: { fontSize: 12, textAlign: 'center', marginTop: 2, lineHeight: 17 },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 6, marginVertical: 10 },
  dot: { borderRadius: 4 },
  link: { fontSize: 13, fontWeight: '800' },
});
