import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useFestivalTheme } from "@/contexts/FestivalThemeContext";
import { useShopInfo } from "@/contexts/ShopInfoContext";
import FestiveLottie from "./FestiveLottie";
import { hasAnimation, openFestivalLink, readableOn, slotAnimation, tintColors, withAlpha } from "@/lib/festival";

/**
 * Account: a festival greeting card addressed to the customer. On wide screens the animated band is on the left and the
 * letter on the right; on phones they stack (band on top, the animation in a round frame on its edge).
 */
export default function FestivalAccountCard({ name }) {
  const theme = useFestivalTheme("account");
  const navigate = useNavigate();
  const { shopInfo } = useShopInfo();
  const tints = useMemo(() => (theme ? { band: tintColors(theme.colors, theme.colors.primary), frame: tintColors(theme.colors, "#FFFFFF") } : null), [theme]);
  if (!theme) return null;

  const c = theme.colors;
  const fg = readableOn(c.primary);
  const ambient = slotAnimation(theme, "ambient");
  const main = slotAnimation(theme, "account");
  const firstName = String(name || "").trim().split(/\s+/)[0];
  const shopName = shopInfo?.shopName || "Sri Krishna Digital World";

  return (
    <div className="mb-4 rounded-[22px] border-2 p-1 md:mb-6" style={{ background: c.background, borderColor: c.primary }}>
      <div className="flex flex-col overflow-hidden rounded-[18px] border md:flex-row" style={{ borderColor: withAlpha(c.accent, 0.9) }}>
        <div className="relative flex h-[84px] items-start justify-end p-2 md:h-auto md:w-[240px] md:shrink-0 md:items-center md:justify-center md:p-6" style={{ background: `linear-gradient(135deg, ${c.primary}, ${c.secondary})` }}>
          {hasAnimation(theme, "ambient") && (
            <FestiveLottie key={ambient.url || ambient.name} url={ambient.url} name={ambient.name} tint={tints.band} fit="cover" className="pointer-events-none absolute inset-0" />
          )}
          <span className="relative max-w-[60%] truncate rounded-full px-2.5 py-0.5 text-xs font-extrabold md:absolute md:right-2 md:top-2" style={{ color: fg, background: "rgba(0,0,0,.18)" }}>
            {theme.emoji} {theme.tamilName || theme.name}
          </span>
          <span className="relative hidden h-36 w-36 items-center justify-center overflow-hidden rounded-full border-[3px] bg-white shadow-lg md:flex" style={{ borderColor: c.accent }}>
            {hasAnimation(theme, "account")
              ? <FestiveLottie key={main.url || main.name} url={main.url} name={main.name} tint={tints.frame} className="h-[90%] w-[90%]" fallback={<span className="text-5xl">{theme.emoji}</span>} />
              : <span className="text-5xl">{theme.emoji}</span>}
          </span>
        </div>

        {/* phone: round frame on the band's edge */}
        <span className="relative mx-auto -mt-12 flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border-[3px] bg-white shadow-md md:hidden" style={{ borderColor: c.accent }}>
          {hasAnimation(theme, "account")
            ? <FestiveLottie key={`m${main.url || main.name}`} url={main.url} name={main.name} tint={tints.frame} className="h-[90%] w-[90%]" fallback={<span className="text-4xl">{theme.emoji}</span>} />
            : <span className="text-4xl">{theme.emoji}</span>}
        </span>

        <div className="flex flex-1 flex-col items-center px-5 pb-5 pt-2.5 text-center md:items-start md:px-8 md:py-7 md:text-left">
          {theme.greeting && <p className="text-lg font-black leading-snug md:text-2xl" style={{ color: c.primary }}>{theme.greeting}</p>}
          <p className="mt-2 text-sm font-bold md:text-base" style={{ color: c.text }}>{firstName ? `Dear ${firstName},` : "Dear customer,"}</p>
          <p className="mt-0.5 text-xs leading-relaxed md:text-sm" style={{ color: withAlpha(c.text, 0.75) }}>Warm wishes to you and your family from all of us at {shopName}.</p>
          <div className="my-3 flex items-center gap-1.5" aria-hidden="true">
            {[0, 1, 2, 3, 4].map((i) => <span key={i} className="rounded-full" style={{ background: i % 2 ? c.accent : c.primary, width: i === 2 ? 8 : 5, height: i === 2 ? 8 : 5 }} />)}
          </div>
          <button type="button" onClick={() => openFestivalLink(navigate, theme.ctaLink)} className="text-sm font-extrabold hover:underline" style={{ color: c.primary }}>
            {theme.offerText ? `${theme.offerText} · ` : ""}{theme.ctaText || "View offers"} →
          </button>
        </div>
      </div>
    </div>
  );
}
