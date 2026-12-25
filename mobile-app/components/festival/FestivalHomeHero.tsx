import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, LayoutChangeEvent, StyleProp, ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient as SvgLinear, RadialGradient, Stop, Path, ClipPath, G, Polygon, Rect } from 'react-native-svg';
import Animated, { FadeInDown, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import { useRouter } from 'expo-router';
import { ChevronRight, Percent } from 'lucide-react-native';
import { useFestivalTheme } from '@/contexts/FestivalThemeContext';
import { useShopInfo } from '@/contexts/ShopInfoContext';
import { openNotificationTarget } from '@/services/notifications';
import FestiveLottie from './FestiveLottie';
import { readableColor, readableOn, shade, slotAnimation, tintFilters, withAlpha, hasAnimation } from './festivalUtils';

const TAB_H = 22; // height of the raised tab in the middle of the top edge
const RADIUS = 22;
const SIDE = 88; // size of the two side animations

/** card outline: rounded rectangle whose top edge rises into a soft tab in the middle (the shop name sits in it) */
const cardPath = (w: number, h: number, tabW: number) => {
  const cx = w / 2;
  const l = cx - tabW / 2;
  const r = cx + tabW / 2;
  const t = TAB_H;
  return [
    `M ${RADIUS} ${t}`,
    `L ${l - 18} ${t}`,
    `C ${l - 2} ${t} ${l} 0 ${l + 16} 0`,
    `L ${r - 16} 0`,
    `C ${r} 0 ${r + 2} ${t} ${r + 18} ${t}`,
    `L ${w - RADIUS} ${t}`,
    `Q ${w} ${t} ${w} ${t + RADIUS}`,
    `L ${w} ${h - RADIUS}`,
    `Q ${w} ${h} ${w - RADIUS} ${h}`,
    `L ${RADIUS} ${h}`,
    `Q 0 ${h} 0 ${h - RADIUS}`,
    `L 0 ${t + RADIUS}`,
    `Q 0 ${t} ${RADIUS} ${t}`,
    'Z',
  ].join(' ');
};

/** thin light rays fanning out from behind the headline */
const rays = (cx: number, cy: number, len: number, count = 16) => {
  const out: string[] = [];
  const step = (Math.PI * 2) / count;
  for (let i = 0; i < count; i += 1) {
    const a = i * step;
    const b = a + step * 0.42;
    out.push(`${cx},${cy} ${cx + Math.cos(a) * len},${cy + Math.sin(a) * len} ${cx + Math.cos(b) * len},${cy + Math.sin(b) * len}`);
  }
  return out;
};

/** gentle up-and-down float for the side animations (off with Reduce Motion) */
function Floating({ children, delay = 0, style }: { children: React.ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  const reduce = useReducedMotion();
  const y = useSharedValue(0);
  useEffect(() => {
    if (reduce) { y.value = 0; return; }
    y.value = withDelay(delay, withRepeat(withTiming(-5, { duration: 1600, easing: Easing.inOut(Easing.sin) }), -1, true));
  }, [reduce, delay, y]);
  const anim = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return <Animated.View style={[style, anim]}>{children}</Animated.View>;
}

/**
 * Home: festival banner shaped like a ticket with a raised tab on top, a deep festive background with light rays and a glow,
 * the greeting and a big glowing headline in the middle, an animation on each side and an offer pill at the bottom.
 */
export default function FestivalHomeHero() {
  const theme = useFestivalTheme('home');
  const { shopInfo } = useShopInfo();
  const router = useRouter();
  const [size, setSize] = useState({ w: 0, h: 0 });

  const look = useMemo(() => {
    if (!theme) return null;
    const c = theme.colors;
    const top = shade(c.primary, 0.12);
    const bottom = shade(c.primary, 0.5);
    const mid = shade(c.primary, 0.3);
    const fg = readableOn(mid);
    return {
      top,
      bottom,
      fg,
      tabFg: readableOn(top),
      headline: readableColor(mid, [c.secondary, c.accent, '#FFD54F'], 3),
      glow: c.secondary,
      filters: tintFilters(c, mid),
    };
  }, [theme]);

  if (!theme || !look) return null;

  const { colors } = theme;
  const left = slotAnimation(theme, 'home');
  const same = (a: { name: string; url: string | null }) => a.name === left.name && a.url === left.url;
  const candidates = [slotAnimation(theme, 'account'), slotAnimation(theme, 'shop')]
    .filter((a) => (a.url || (a.name && a.name !== 'none')) && !same(a));
  const right = candidates[0] || left;
  const mirrored = right === left;
  const showSides = hasAnimation(theme, 'home');
  const shopName = shopInfo?.shopName || 'Krishna Digital World';
  const open = () => openNotificationTarget(router, { link: theme.ctaLink || '/deals' });

  const { w, h } = size;
  const tabW = Math.min(196, w * 0.58); // wide enough for "Sri Krishna Digital World"
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (Math.abs(width - w) > 0.5 || Math.abs(height - h) > 0.5) setSize({ w: width, h: height });
  };
  const pillBg = withAlpha('#000000', 0.28);

  return (
    <Animated.View entering={FadeInDown.duration(500)} style={styles.wrap}>
      <Pressable
        onPress={open}
        onLayout={onLayout}
        accessibilityRole="button"
        accessibilityLabel={`${theme.headline || theme.name}. ${theme.offerText || ''} ${theme.ctaText || ''}`}
        style={styles.card}
      >
        {w > 0 && (
          <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
            <Defs>
              <SvgLinear id="bg" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={look.top} />
                <Stop offset="1" stopColor={look.bottom} />
              </SvgLinear>
              <RadialGradient id="glow" cx={w / 2} cy={h * 0.42} r={w * 0.42} gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor={look.glow} stopOpacity={0.45} />
                <Stop offset="0.55" stopColor={look.glow} stopOpacity={0.12} />
                <Stop offset="1" stopColor={look.glow} stopOpacity={0} />
              </RadialGradient>
              <ClipPath id="shape">
                <Path d={cardPath(w, h, tabW)} />
              </ClipPath>
            </Defs>
            <Path d={cardPath(w, h, tabW)} fill="url(#bg)" />
            <G clipPath="url(#shape)">
              {rays(w / 2, h * 0.42, Math.max(w, h)).map((p) => (
                <Polygon key={p} points={p} fill="#FFFFFF" opacity={0.05} />
              ))}
              <Rect x={0} y={0} width={w} height={h} fill="url(#glow)" />
            </G>
            <Path d={cardPath(w, h, tabW)} fill="none" stroke={withAlpha(colors.secondary, 0.55)} strokeWidth={1.2} />
          </Svg>
        )}

        {hasAnimation(theme, 'ambient') && (
          <View style={styles.ambient} pointerEvents="none">
            <FestiveLottie name={slotAnimation(theme, 'ambient').name} url={slotAnimation(theme, 'ambient').url} resizeMode="cover" style={StyleSheet.absoluteFill} colorFilters={look.filters} />
          </View>
        )}

        <View style={[styles.tab, { width: tabW }]}>
          <Text style={[styles.tabText, { color: look.tabFg }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{shopName}</Text>
        </View>

        <View style={styles.row}>
          {showSides && (
            <Floating style={styles.side}>
              <FestiveLottie name={left.name} url={left.url} style={styles.sideAnim} colorFilters={look.filters} />
            </Floating>
          )}

          <View style={styles.center}>
            {!!theme.greeting && (
              <Text style={[styles.greeting, { color: look.fg }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                {theme.greeting}
              </Text>
            )}
            <Text
              style={[styles.headline, { color: look.headline, textShadowColor: withAlpha(look.glow, 0.7) }]}
              numberOfLines={2}
              adjustsFontSizeToFit
              minimumFontScale={0.72}
            >
              {theme.headline || theme.name}
            </Text>
            {!!theme.subtitle && <Text style={[styles.subtitle, { color: look.fg }]} numberOfLines={2}>{theme.subtitle}</Text>}
          </View>

          {showSides && (
            <Floating style={styles.side} delay={800}>
              <FestiveLottie name={right.name} url={right.url} style={[styles.sideAnim, mirrored && styles.mirror]} colorFilters={look.filters} />
            </Floating>
          )}
        </View>

        <View style={[styles.pill, { backgroundColor: pillBg, borderColor: withAlpha(colors.secondary, 0.5) }]}>
          {!!theme.offerText && (
            <>
              <View style={[styles.pct, { backgroundColor: colors.accent }]}>
                <Percent size={11} color={readableOn(colors.accent, colors.text)} strokeWidth={3} />
              </View>
              <Text style={styles.pillOffer} numberOfLines={1}>{theme.offerText}</Text>
              <View style={styles.dot} />
            </>
          )}
          <Text style={[styles.pillCta, { color: look.headline }]} numberOfLines={1}>{theme.ctaText || 'Shop Now'}</Text>
          <ChevronRight size={13} color={look.headline} strokeWidth={3} />
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginHorizontal: 12, marginTop: 10, marginBottom: 10 }, // sits just above "Shop by Category" on Home
  card: { minHeight: 200, paddingTop: TAB_H, paddingBottom: 12 },
  ambient: { position: 'absolute', top: TAB_H, left: 0, right: 0, bottom: 0, borderRadius: RADIUS, overflow: 'hidden', opacity: 0.85 },
  tab: { position: 'absolute', top: 0, alignSelf: 'center', height: TAB_H + 4, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  tabText: { fontSize: 11, fontWeight: '900', letterSpacing: 0.4 },
  row: { flexDirection: 'row', alignItems: 'center', paddingTop: 12, paddingHorizontal: 4 },
  side: { width: SIDE, height: SIDE, alignItems: 'center', justifyContent: 'center' },
  sideAnim: { width: SIDE, height: SIDE },
  mirror: { transform: [{ scaleX: -1 }] },
  center: { flex: 1, alignItems: 'center', paddingHorizontal: 2 },
  greeting: { fontSize: 12, fontWeight: '800', textAlign: 'center', opacity: 0.95, marginBottom: 2 },
  headline: { fontSize: 25, lineHeight: 29, fontWeight: '900', textAlign: 'center', textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 12, letterSpacing: 0.3 },
  subtitle: { fontSize: 10.5, lineHeight: 14, textAlign: 'center', marginTop: 4, opacity: 0.85 },
  pill: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, borderRadius: 999, borderWidth: 1, paddingLeft: 6, paddingRight: 12, paddingVertical: 6, maxWidth: '92%' },
  pct: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  pillOffer: { color: '#FFFFFF', fontSize: 13, fontWeight: '900', flexShrink: 1 },
  dot: { width: 3, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.6)' },
  pillCta: { fontSize: 12, fontWeight: '800' },
});
