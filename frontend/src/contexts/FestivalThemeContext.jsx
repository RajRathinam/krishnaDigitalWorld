import { createContext, useContext, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { festivalApi } from "@/services/api";
import { isHex } from "@/lib/festival";

const DEFAULT_COLORS = { primary: "#E65100", secondary: "#FFB300", accent: "#FFD54F", background: "#FFF8E1", text: "#3E2723" };
const str = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** never trust the payload shape: an odd value must not break a page */
export const sanitizeFestival = (raw) => {
  if (!raw || typeof raw !== "object" || !raw.id) return null;
  const colors = { ...DEFAULT_COLORS };
  for (const k of Object.keys(DEFAULT_COLORS)) if (isHex(raw.colors?.[k])) colors[k] = raw.colors[k];
  const goal = Number(raw.cartGoalAmount);
  return {
    id: Number(raw.id),
    key: String(raw.key || "festival"),
    name: str(raw.name) || "Festival",
    tamilName: str(raw.tamilName),
    emoji: str(raw.emoji) || "🎉",
    greeting: str(raw.greeting),
    headline: str(raw.headline),
    subtitle: str(raw.subtitle),
    offerText: str(raw.offerText),
    ctaText: str(raw.ctaText),
    ctaLink: str(raw.ctaLink),
    cartMessage: str(raw.cartMessage),
    cartGoalAmount: Number.isFinite(goal) && goal > 0 ? goal : null,
    screens: { home: true, shop: true, cart: true, account: true, intro: true, ...(raw.screens && typeof raw.screens === "object" ? raw.screens : {}) },
    colors,
    animations: raw.animations && typeof raw.animations === "object" ? raw.animations : {},
    customLottie: raw.customLottie && typeof raw.customLottie === "object" ? raw.customLottie : {},
    startDate: str(raw.startDate),
  };
};

const FestivalThemeContext = createContext(null);

/**
 * The festival theme the admin switched on (GET /api/festival-theme). Checked again every 30 minutes and when the tab comes back
 * into view, so a festival that starts or ends while the site is open shows up without a reload. Never blocks the page: no theme,
 * an error or an old server simply means no festival sections.
 */
export function FestivalThemeProvider({ children }) {
  const { data } = useQuery({
    queryKey: ["festival-theme"],
    queryFn: festivalApi.getActive,
    staleTime: 5 * 60 * 1000,
    refetchInterval: 30 * 60 * 1000,
    refetchOnWindowFocus: true,
    retry: 1,
  });
  const theme = useMemo(() => sanitizeFestival(data), [data]);
  return <FestivalThemeContext.Provider value={theme}>{children}</FestivalThemeContext.Provider>;
}

/** the festival theme for a page ('home' | 'shop' | 'cart' | 'account' | 'intro'), or null (none / switched off for that page) */
export const useFestivalTheme = (screen) => {
  const theme = useContext(FestivalThemeContext);
  if (!theme) return null;
  if (screen && theme.screens[screen] === false) return null;
  return theme;
};
