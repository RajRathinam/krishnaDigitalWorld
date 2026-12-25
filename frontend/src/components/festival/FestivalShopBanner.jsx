import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { useFestivalTheme } from "@/contexts/FestivalThemeContext";
import FestiveLottie from "./FestiveLottie";
import { ANIMATION_ASPECT, hasAnimation, openFestivalLink, readableColor, readableOn, slotAnimation, tintColors } from "@/lib/festival";

/**
 * Product listing: a garland (thoranam / string lights) hanging over a ribbon with a round animated badge, the offer in big
 * letters and a "Shop now" button (a different design from the home banner).
 */
export default function FestivalShopBanner() {
  const theme = useFestivalTheme("shop");
  const navigate = useNavigate();
  const tints = useMemo(() => (theme ? { ribbon: tintColors(theme.colors, theme.colors.primary), badge: tintColors(theme.colors, "#FFFFFF") } : null), [theme]);
  if (!theme) return null;

  const c = theme.colors;
  const fg = readableOn(c.primary);
  const offerColor = readableColor(c.primary, [c.accent, c.secondary]);
  const icon = slotAnimation(theme, "shop");
  const garland = slotAnimation(theme, "garland");
  const showGarland = hasAnimation(theme, "garland");
  const aspect = garland.url ? 400 / 70 : ANIMATION_ASPECT[garland.name] || 400 / 70;

  return (
    <div className="relative mb-4 md:mb-6" style={{ paddingTop: showGarland ? 18 : 0 }}>
      <button
        type="button"
        onClick={() => openFestivalLink(navigate, theme.ctaLink)}
        className="relative flex w-full items-center gap-3 overflow-hidden rounded-2xl border-2 px-3 pb-3 text-left transition-shadow hover:shadow-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 md:gap-5 md:px-6 md:pb-4"
        style={{ background: c.primary, borderColor: c.accent, paddingTop: showGarland ? 34 : 12, "--tw-ring-color": c.accent }}
        aria-label={`${theme.offerText || ""} ${theme.headline || theme.name}`}
      >
        {/* diagonal stripes */}
        <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: "repeating-linear-gradient(110deg, transparent 0 46px, rgba(255,255,255,.07) 46px 64px)" }} />
        <span className="relative flex h-[62px] w-[62px] shrink-0 items-center justify-center overflow-hidden rounded-full border-2 bg-white md:h-[84px] md:w-[84px]" style={{ borderColor: c.accent }}>
          {hasAnimation(theme, "shop")
            ? <FestiveLottie key={icon.url || icon.name} url={icon.url} name={icon.name} tint={tints.badge} className="h-[92%] w-[92%]" fallback={<span className="text-3xl">{theme.emoji}</span>} />
            : <span className="text-3xl">{theme.emoji}</span>}
        </span>
        <span className="relative min-w-0 flex-1">
          <span className="block truncate text-[11px] font-bold opacity-90 md:text-sm" style={{ color: fg }}>{theme.greeting || theme.name}</span>
          <span className="block truncate text-[20px] font-black leading-tight md:text-[30px]" style={{ color: offerColor, textShadow: "0 1px 2px rgba(0,0,0,.25)" }}>{theme.offerText || theme.headline || theme.name}</span>
          {theme.offerText && theme.headline && <span className="block truncate text-[11px] opacity-85 md:text-sm" style={{ color: fg }}>{theme.headline}</span>}
        </span>
        <span className="relative flex shrink-0 items-center gap-2 rounded-full px-2.5 py-2.5 font-extrabold md:px-5" style={{ background: c.accent, color: readableOn(c.accent, c.text) }}>
          <span className="hidden text-sm md:inline">{theme.ctaText || "Shop Now"}</span>
          <ArrowRight className="h-4 w-4" strokeWidth={3} />
        </span>
      </button>
      {showGarland && (
        // the garland keeps its shape: on wide screens it repeats along the top instead of being stretched
        <div className="pointer-events-none absolute inset-x-0 top-0 flex h-[64px] justify-center overflow-hidden" aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <FestiveLottie key={`${garland.url || garland.name}-${i}`} url={garland.url} name={garland.name} tint={tints.ribbon} className="h-full shrink-0" style={{ aspectRatio: aspect }} />
          ))}
        </div>
      )}
    </div>
  );
}
