import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useFestivalTheme } from "@/contexts/FestivalThemeContext";
import FestiveLottie from "./FestiveLottie";
import { formatRupees, hasAnimation, openFestivalLink, slotAnimation, tintColors, withAlpha } from "@/lib/festival";

/**
 * Cart: a festival "ticket" - animated gift on the stub, a perforated edge, the festival message and (when the admin set a goal)
 * a progress bar to that amount. Crossing the goal while the cart is open plays a confetti burst once.
 */
export default function FestivalCartOffer({ subtotal = 0 }) {
  const theme = useFestivalTheme("cart");
  const tint = useMemo(() => (theme ? tintColors(theme.colors, theme.colors.background) : null), [theme]);
  const goal = theme?.cartGoalAmount || 0;
  const reached = goal > 0 && subtotal >= goal;
  const pct = goal > 0 ? Math.min(100, (subtotal / goal) * 100) : 0;

  const wasReached = useRef(reached);
  const [celebrate, setCelebrate] = useState(false);
  useEffect(() => {
    if (reached && !wasReached.current) setCelebrate(true);
    wasReached.current = reached;
  }, [reached]);

  if (!theme) return null;
  const c = theme.colors;
  const gift = slotAnimation(theme, "cart");
  const line = withAlpha(c.primary, 0.35);

  return (
    <div className="relative flex min-h-[112px] overflow-hidden rounded-2xl border-[1.5px] bg-card" style={{ borderColor: line }}>
      <div className="flex w-[96px] shrink-0 items-center justify-center md:w-[140px]" style={{ background: c.background }}>
        {hasAnimation(theme, "cart")
          ? <FestiveLottie key={gift.url || gift.name} url={gift.url} name={gift.name} tint={tint} className="h-[88px] w-[88px] md:h-[120px] md:w-[120px]" fallback={<span className="text-4xl">{theme.emoji}</span>} />
          : <span className="text-4xl">{theme.emoji}</span>}
      </div>
      {/* perforation with two half-circle notches */}
      <div className="relative w-[10px] shrink-0" aria-hidden="true">
        <span className="absolute -left-[5px] -top-[10px] h-5 w-5 rounded-full border-[1.5px] bg-background" style={{ borderColor: line }} />
        <span className="absolute inset-y-[12px] left-1/2 border-l-[1.5px] border-dashed" style={{ borderColor: withAlpha(c.primary, 0.45) }} />
        <span className="absolute -bottom-[10px] -left-[5px] h-5 w-5 rounded-full border-[1.5px] bg-background" style={{ borderColor: line }} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-center py-3 pl-2 pr-4 md:py-4 md:pr-6">
        <p className="truncate text-xs font-black md:text-sm" style={{ color: c.primary }}>{theme.emoji} {theme.greeting || theme.name}</p>
        <p className="mt-1 line-clamp-3 text-sm font-semibold leading-snug text-foreground md:text-base">{theme.cartMessage || theme.headline || theme.name}</p>
        {goal > 0 && (
          <div className="mt-2.5">
            <div className="h-2 overflow-hidden rounded-full" style={{ background: withAlpha(c.primary, 0.12) }} role="progressbar" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(subtotal, goal)}>
              <div className="h-full rounded-full transition-[width] duration-700 ease-out" style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${c.primary}, ${c.secondary})` }} />
            </div>
            <p className={`mt-1.5 text-xs font-bold ${reached ? "text-emerald-600" : "text-muted-foreground"}`}>
              {reached ? `🎉 You reached ${formatRupees(goal)}!` : `Add ${formatRupees(goal - subtotal)} more to reach ${formatRupees(goal)}`}
            </p>
          </div>
        )}
      </div>
      {celebrate && (
        <FestiveLottie name="confetti" loop={false} fit="cover" className="pointer-events-none absolute inset-0" onComplete={() => setCelebrate(false)} />
      )}
    </div>
  );
}

/** Empty cart: the festival animation and greeting above the usual "Your cart is empty" text */
export function FestivalCartEmpty() {
  const theme = useFestivalTheme("cart");
  const navigate = useNavigate();
  const tint = useMemo(() => (theme ? tintColors(theme.colors, theme.colors.background) : null), [theme]);
  if (!theme) return null;
  const c = theme.colors;
  const gift = slotAnimation(theme, "cart");
  return (
    <button
      type="button"
      onClick={() => openFestivalLink(navigate, theme.ctaLink)}
      className="mx-auto mb-6 flex w-full max-w-sm flex-col items-center rounded-3xl border px-5 pb-5 transition-shadow hover:shadow-md focus:outline-none focus-visible:ring-2"
      style={{ background: c.background, borderColor: withAlpha(c.primary, 0.25), "--tw-ring-color": c.primary }}
    >
      {hasAnimation(theme, "cart") && <FestiveLottie key={gift.url || gift.name} url={gift.url} name={gift.name} tint={tint} className="h-40 w-40" />}
      <span className={`text-lg font-black ${hasAnimation(theme, "cart") ? "" : "pt-5"}`} style={{ color: c.primary }}>{theme.greeting || theme.name}</span>
      {theme.offerText && <span className="mt-1 text-sm font-bold" style={{ color: c.text }}>{theme.offerText} · {theme.ctaText || "Shop Now"} →</span>}
    </button>
  );
}
