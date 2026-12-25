import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronRight, Percent } from "lucide-react";
import { useFestivalTheme } from "@/contexts/FestivalThemeContext";
import { useShopInfo } from "@/contexts/ShopInfoContext";
import FestiveLottie from "./FestiveLottie";
import { ANIMATION_ASPECT, STRIP_ANIMATIONS, hasAnimation, openFestivalLink, readableColor, readableOn, shade, slotAnimation, tintColors, withAlpha } from "@/lib/festival";

const TAB_H = 24;
const R = 24;

/** card outline: rounded rectangle whose top edge rises into a soft tab in the middle (same shape as the app's home card) */
const cardPath = (w, h, tabW) => {
  const cx = w / 2, l = cx - tabW / 2, r = cx + tabW / 2, t = TAB_H;
  return `M ${R} ${t} L ${l - 20} ${t} C ${l - 2} ${t} ${l} 0 ${l + 18} 0 L ${r - 18} 0 C ${r} 0 ${r + 2} ${t} ${r + 20} ${t} L ${w - R} ${t} Q ${w} ${t} ${w} ${t + R} L ${w} ${h - R} Q ${w} ${h} ${w - R} ${h} L ${R} ${h} Q 0 ${h} 0 ${h - R} L 0 ${t + R} Q 0 ${t} ${R} ${t} Z`;
};

/** thin light rays fanning out from behind the headline */
const rays = (cx, cy, len, count = 20) => Array.from({ length: count }, (_, i) => {
  const a = (i * Math.PI * 2) / count, b = a + ((Math.PI * 2) / count) * 0.42;
  return `${cx},${cy} ${cx + Math.cos(a) * len},${cy + Math.sin(a) * len} ${cx + Math.cos(b) * len},${cy + Math.sin(b) * len}`;
});

/**
 * Home: festival banner shaped like a ticket with a raised tab (shop name), deep festive background with light rays and a glow,
 * the greeting and a big glowing headline in the middle, an animation on each side and an offer pill. The whole card is a link.
 */
export default function FestivalHomeBanner() {
  const theme = useFestivalTheme("home");
  const { shopInfo } = useShopInfo();
  const navigate = useNavigate();
  const box = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const measure = () => setSize((s) => (Math.abs(s.w - el.offsetWidth) > 0.5 || Math.abs(s.h - el.offsetHeight) > 0.5 ? { w: el.offsetWidth, h: el.offsetHeight } : s));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [theme?.id]);

  const look = useMemo(() => {
    if (!theme) return null;
    const c = theme.colors;
    const top = shade(c.primary, 0.12);
    const mid = shade(c.primary, 0.3);
    return { top, bottom: shade(c.primary, 0.5), fg: readableOn(mid), tabFg: readableOn(top), gold: readableColor(mid, [c.secondary, c.accent, "#FFD54F"], 3), tint: tintColors(c, mid) };
  }, [theme]);

  if (!theme || !look) return null;

  const c = theme.colors;
  const left = slotAnimation(theme, "home");
  const same = (a) => a.name === left.name && a.url === left.url;
  const right = [slotAnimation(theme, "account"), slotAnimation(theme, "shop")].find((a) => (a.url || (a.name && a.name !== "none")) && !same(a)) || left;
  const mirrored = right === left;
  const sides = hasAnimation(theme, "home");
  const ambient = slotAnimation(theme, "ambient");
  const stripAmbient = !ambient.url && STRIP_ANIMATIONS.includes(ambient.name);
  const shopName = shopInfo?.shopName || "Sri Krishna Digital World";
  const { w, h } = size;
  const tabW = Math.min(280, Math.max(190, w * 0.3));
  const d = w > 0 ? cardPath(w, h, tabW) : "";
  const id = `fh${theme.id}`;

  return (
    <section className="container pt-4 md:pt-6" aria-label={`${theme.name} offers`}>
      <button
        type="button"
        ref={box}
        onClick={() => openFestivalLink(navigate, theme.ctaLink)}
        className="group relative block w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 rounded-[24px] sm:min-h-[210px]"
        style={{ paddingTop: TAB_H, "--tw-ring-color": c.secondary }}
        aria-label={`${theme.headline || theme.name}. ${theme.offerText || ""} ${theme.ctaText || "Shop now"}`}
      >
        {w > 0 && (
          <svg width={w} height={h} className="pointer-events-none absolute inset-0" aria-hidden="true">
            <defs>
              <linearGradient id={`${id}bg`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={look.top} /><stop offset="1" stopColor={look.bottom} /></linearGradient>
              <radialGradient id={`${id}gl`} cx={w / 2} cy={h * 0.45} r={Math.max(w * 0.32, 220)} gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor={c.secondary} stopOpacity="0.45" /><stop offset="0.55" stopColor={c.secondary} stopOpacity="0.12" /><stop offset="1" stopColor={c.secondary} stopOpacity="0" />
              </radialGradient>
              <clipPath id={`${id}cp`}><path d={d} /></clipPath>
            </defs>
            <path d={d} fill={`url(#${id}bg)`} />
            <g clipPath={`url(#${id}cp)`}>
              {rays(w / 2, h * 0.45, Math.max(w, h)).map((p) => <polygon key={p} points={p} fill="#FFFFFF" opacity="0.05" />)}
              <rect width={w} height={h} fill={`url(#${id}gl)`} />
            </g>
            <path d={d} fill="none" stroke={withAlpha(c.secondary, 0.55)} strokeWidth="1.5" />
          </svg>
        )}

        {hasAnimation(theme, "ambient") && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 overflow-hidden opacity-80" style={{ top: TAB_H, borderRadius: R }}>
            {stripAmbient
              ? <FestiveLottie key={ambient.name} name={ambient.name} tint={look.tint} className="absolute inset-x-0 bottom-0" style={{ aspectRatio: ANIMATION_ASPECT[ambient.name] || 3 }} />
              : <FestiveLottie key={ambient.url || ambient.name} url={ambient.url} name={ambient.name} tint={look.tint} fit="cover" className="absolute inset-0" />}
          </div>
        )}

        <span className="absolute left-1/2 top-0 flex -translate-x-1/2 items-center justify-center px-4" style={{ width: tabW, height: TAB_H + 6 }}>
          <span className="truncate text-[11px] md:text-[13px] font-black tracking-wide" style={{ color: look.tabFg }}>{shopName}</span>
        </span>

        <span className="relative flex items-center gap-0.5 px-1.5 pt-3 sm:gap-1 sm:px-2 md:px-10 md:pt-4">
          {sides && (
            <span className="flex h-[64px] w-[64px] shrink-0 items-center justify-center motion-safe:animate-[festivalFloat_3.2s_ease-in-out_infinite] sm:h-[120px] sm:w-[120px] md:h-[170px] md:w-[170px]">
              <FestiveLottie key={left.url || left.name} url={left.url} name={left.name} tint={look.tint} className="h-full w-full" />
            </span>
          )}

          <span className="flex min-w-0 flex-1 flex-col items-center px-1 text-center">
            {theme.greeting && <span className="max-w-full line-clamp-2 break-words text-[11px] font-extrabold leading-snug sm:text-[14px] md:text-[17px]" style={{ color: look.fg }}>{theme.greeting}</span>}
            <span className="mt-0.5 line-clamp-2 text-[20px] font-black leading-[1.15] tracking-tight sm:text-[32px] md:text-[44px]" style={{ color: look.gold, textShadow: `0 0 14px ${withAlpha(c.secondary, 0.7)}` }}>
              {theme.headline || theme.name}
            </span>
            {theme.subtitle && <span className="mt-1.5 line-clamp-2 max-w-xl text-[11px] opacity-90 sm:text-[13px] md:text-[15px]" style={{ color: look.fg }}>{theme.subtitle}</span>}
          </span>

          {sides && (
            <span className="flex h-[64px] w-[64px] shrink-0 items-center justify-center motion-safe:animate-[festivalFloat_3.2s_ease-in-out_1.2s_infinite] sm:h-[120px] sm:w-[120px] md:h-[170px] md:w-[170px]">
              <FestiveLottie key={right.url || right.name} url={right.url} name={right.name} tint={look.tint} className="h-full w-full" style={mirrored ? { transform: "scaleX(-1)" } : undefined} />
            </span>
          )}
        </span>

        <span className="relative mx-auto mb-3.5 mt-3 flex w-max max-w-[92%] items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-4 transition-transform group-hover:scale-[1.03] md:mb-5 md:py-2 md:pl-2 md:pr-5" style={{ background: "rgba(0,0,0,.28)", borderColor: withAlpha(c.secondary, 0.5) }}>
          {theme.offerText && (
            <>
              <span className="flex h-5 w-5 items-center justify-center rounded-full md:h-7 md:w-7" style={{ background: c.accent, color: readableOn(c.accent, c.text) }}><Percent className="h-3 w-3 md:h-4 md:w-4" strokeWidth={3} /></span>
              <span className="truncate text-[13px] font-black text-white md:text-[17px]">{theme.offerText}</span>
              <span className="h-1 w-1 rounded-full bg-white/60" />
            </>
          )}
          <span className="flex items-center whitespace-nowrap text-[12px] font-extrabold md:text-[15px]" style={{ color: look.gold }}>{theme.ctaText || "Shop Now"}<ChevronRight className="h-4 w-4" strokeWidth={3} /></span>
        </span>
      </button>
    </section>
  );
}
