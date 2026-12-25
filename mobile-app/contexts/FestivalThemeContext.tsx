import React, { createContext, useContext, useEffect, useMemo } from 'react';
import { AppState } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { festivalApi } from '@/services/api';

export type FestivalScreen = 'home' | 'shop' | 'cart' | 'account' | 'intro';
export type FestivalSlot = 'home' | 'ambient' | 'shop' | 'garland' | 'cart' | 'account' | 'intro';

export type FestivalColors = {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  text: string;
};

export type FestivalTheme = {
  id: number;
  key: string;
  name: string;
  tamilName: string | null;
  emoji: string;
  greeting: string | null;
  headline: string | null;
  subtitle: string | null;
  offerText: string | null;
  ctaText: string | null;
  ctaLink: string | null;
  cartMessage: string | null;
  cartGoalAmount: number | null;
  screens: Record<FestivalScreen, boolean>;
  colors: FestivalColors;
  animations: Record<FestivalSlot, string>;
  customLottie: Partial<Record<FestivalSlot, string>>;
  /** uploaded sound (/uploads/festival/...) of the gift won screen; null = the bundled cracker sound */
  giftSound: string | null;
  startDate: string | null;
  endDate: string | null;
  version: string | null;
};

const DEFAULT_COLORS: FestivalColors = { primary: '#E65100', secondary: '#FFB300', accent: '#FFD54F', background: '#FFF8E1', text: '#3E2723' };
const HEX = /^#[0-9A-Fa-f]{6}$/;
const str = (v: any) => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** never trust the payload shape: an odd value must not crash a screen */
const sanitize = (raw: any): FestivalTheme | null => {
  if (!raw || typeof raw !== 'object' || !raw.id) return null;
  const colors = { ...DEFAULT_COLORS };
  for (const k of Object.keys(DEFAULT_COLORS) as (keyof FestivalColors)[]) {
    if (typeof raw.colors?.[k] === 'string' && HEX.test(raw.colors[k])) colors[k] = raw.colors[k];
  }
  const screens = { home: true, shop: true, cart: true, account: true, intro: true, ...(raw.screens || {}) };
  const goal = Number(raw.cartGoalAmount);
  return {
    id: Number(raw.id),
    key: String(raw.key || 'festival'),
    name: str(raw.name) || 'Festival',
    tamilName: str(raw.tamilName),
    emoji: str(raw.emoji) || '🎉',
    greeting: str(raw.greeting),
    headline: str(raw.headline),
    subtitle: str(raw.subtitle),
    offerText: str(raw.offerText),
    ctaText: str(raw.ctaText),
    ctaLink: str(raw.ctaLink),
    cartMessage: str(raw.cartMessage),
    cartGoalAmount: Number.isFinite(goal) && goal > 0 ? goal : null,
    screens,
    colors,
    animations: (raw.animations && typeof raw.animations === 'object' ? raw.animations : {}) as FestivalTheme['animations'],
    customLottie: (raw.customLottie && typeof raw.customLottie === 'object' ? raw.customLottie : {}) as FestivalTheme['customLottie'],
    giftSound: str(raw.giftSound),
    startDate: str(raw.startDate),
    endDate: str(raw.endDate),
    version: str(raw.version),
  };
};

type Ctx = { theme: FestivalTheme | null; appReady: boolean };
const FestivalThemeContext = createContext<Ctx>({ theme: null, appReady: false });

/**
 * Loads the festival theme the admin switched on (GET /api/festival-theme). Checks again every 30 minutes and whenever the
 * app comes back to the foreground, so a festival that starts or ends while the app is open shows up without a restart.
 * `appReady` = the splash screen is gone (the welcome pop-up waits for it).
 */
export function FestivalThemeProvider({ children, appReady }: { children: React.ReactNode; appReady: boolean }) {
  const { data, refetch } = useQuery({
    queryKey: ['festival-theme'],
    queryFn: festivalApi.getActive,
    staleTime: 5 * 60 * 1000,
    refetchInterval: 30 * 60 * 1000,
    retry: 1,
  });

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') refetch(); });
    return () => sub.remove();
  }, [refetch]);

  const theme = useMemo(() => sanitize(data), [data]);
  const value = useMemo(() => ({ theme, appReady }), [theme, appReady]);
  return <FestivalThemeContext.Provider value={value}>{children}</FestivalThemeContext.Provider>;
}

/** the festival theme for a screen, or null when there is none or the admin switched that screen off */
export const useFestivalTheme = (screen?: FestivalScreen): FestivalTheme | null => {
  const { theme } = useContext(FestivalThemeContext);
  if (!theme) return null;
  if (screen && theme.screens[screen] === false) return null;
  return theme;
};

export const useFestivalAppReady = () => useContext(FestivalThemeContext).appReady;
