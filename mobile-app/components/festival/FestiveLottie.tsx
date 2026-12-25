import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import LottieView from 'lottie-react-native';
// expo-router 58 ships its own copy of React Navigation: the hook must come from expo-router, the one from
// @react-navigation/native looks at a different context and throws "Couldn't find a navigation object".
import { useIsFocused } from 'expo-router';
import { getFestivalAnimation } from '@/constants/festivalAnimations';
import { resolveLottieUrl, type ColorFilter } from './festivalUtils';

// Uploaded animations are downloaded once per app run and shared by every screen.
const remoteCache = new Map<string, Promise<object | null>>();
const loadRemote = (url: string) => {
  let p = remoteCache.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => (j && typeof j === 'object' && Array.isArray((j as any).layers) ? (j as object) : null))
      .catch(() => null);
    p.then((j) => { if (!j) remoteCache.delete(url); }); // try again next time
    remoteCache.set(url, p);
  }
  return p;
};

/** follows the phone's "Remove animations" / "Reduce motion" setting */
const useReduceMotion = () => {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => { if (alive) setReduce(v); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => { alive = false; sub.remove(); };
  }, []);
  return reduce;
};

export type FestiveLottieProps = {
  /** bundled animation name (constants/festivalAnimations.ts) */
  name?: string | null;
  /** uploaded / https Lottie that replaces the bundled one (falls back to it when it cannot be loaded) */
  url?: string | null;
  style?: StyleProp<ViewStyle>;
  colorFilters?: ColorFilter[];
  loop?: boolean;
  speed?: number;
  resizeMode?: 'cover' | 'contain' | 'center';
  playing?: boolean;
  onFinish?: () => void;
};

function FestiveLottieView({ name, url, style, colorFilters, loop = true, speed = 1, resizeMode = 'contain', playing = true, onFinish }: FestiveLottieProps) {
  const ref = useRef<LottieView>(null);
  const reduce = useReduceMotion();
  const remoteUrl = resolveLottieUrl(url);
  const [remote, setRemote] = useState<object | null | undefined>(remoteUrl ? undefined : null);

  useEffect(() => {
    if (!remoteUrl) { setRemote(null); return undefined; }
    let alive = true;
    setRemote(undefined);
    loadRemote(remoteUrl).then((j) => { if (alive) setRemote(j); });
    return () => { alive = false; };
  }, [remoteUrl]);

  const bundled = useMemo(() => getFestivalAnimation(name), [name]);
  const source = remoteUrl ? (remote === undefined ? null : remote || bundled) : bundled;
  const active = playing && !reduce;

  useEffect(() => {
    if (!ref.current || !source) return;
    if (active) ref.current.resume();
    else ref.current.pause();
  }, [active, source]);

  return (
    <View style={style} pointerEvents="none">
      {source ? (
        <LottieView
          ref={ref}
          source={source as any}
          style={StyleSheet.absoluteFill}
          autoPlay={active}
          loop={loop}
          speed={speed}
          resizeMode={resizeMode}
          colorFilters={colorFilters}
          onAnimationFinish={onFinish ? () => onFinish() : undefined}
          progress={reduce ? 0.6 : undefined}
        />
      ) : null}
    </View>
  );
}

// LottieView turns its source into a JSON string on every render, so re-render only when something visible changes
const same = (a: FestiveLottieProps, b: FestiveLottieProps) => a.name === b.name && a.url === b.url && a.loop === b.loop && a.speed === b.speed
  && a.resizeMode === b.resizeMode && a.playing === b.playing && a.onFinish === b.onFinish
  && JSON.stringify(a.colorFilters || null) === JSON.stringify(b.colorFilters || null)
  && JSON.stringify(StyleSheet.flatten(a.style) || null) === JSON.stringify(StyleSheet.flatten(b.style) || null);

/** use outside a navigator screen (pop-ups at the app root) */
export const FestiveLottieStatic = React.memo(FestiveLottieView, same);

/** use inside a screen: pauses while the screen is not shown (other tab) to save battery */
export default function FestiveLottie(props: FestiveLottieProps) {
  const focused = useIsFocused();
  return <FestiveLottieStatic {...props} playing={(props.playing ?? true) && focused} />;
}
