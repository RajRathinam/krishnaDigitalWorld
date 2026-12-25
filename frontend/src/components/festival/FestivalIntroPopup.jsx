import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { X } from "lucide-react";
import { useFestivalTheme } from "@/contexts/FestivalThemeContext";
import { useAuth } from "@/contexts/AuthContext";
import FestiveLottie from "./FestiveLottie";
import { STRIP_ANIMATIONS, hasAnimation, openFestivalLink, readableColor, readableOn, slotAnimation, tintColors } from "@/lib/festival";

const SHOW_DELAY_MS = 1500;
const AUTO_CLOSE_MS = 9000;
const seenKey = (id, start) => `festival_intro_seen:${id}:${start || "open"}`;

/**
 * Welcome pop-up: once per festival (per run of its dates) in this browser, only for a signed-in customer (guests get the sign-up
 * dialog instead). Closes by itself after a few seconds, on Esc, on the backdrop or with the close button.
 */
export default function FestivalIntroPopup() {
  const theme = useFestivalTheme("intro");
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const closeBtn = useRef(null);
  const tint = useMemo(() => (theme ? tintColors(theme.colors, "#000000") : null), [theme]);

  useEffect(() => {
    if (!theme || !user) return undefined;
    const key = seenKey(theme.id, theme.startDate);
    let seen = true;
    try { seen = Boolean(localStorage.getItem(key)); } catch { /* private mode: skip the pop-up */ }
    if (seen) return undefined;
    const t = setTimeout(() => {
      try { localStorage.setItem(key, "1"); } catch { /* ignore */ }
      setOpen(true);
    }, SHOW_DELAY_MS);
    return () => clearTimeout(t);
  }, [theme, user]);

  useEffect(() => {
    if (!open) return undefined;
    closeBtn.current?.focus();
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    const t = setTimeout(() => setOpen(false), AUTO_CLOSE_MS);
    return () => { window.removeEventListener("keydown", onKey); clearTimeout(t); };
  }, [open]);

  if (!theme || !open) return null;
  const c = theme.colors;
  const main = slotAnimation(theme, "intro");
  const ambient = slotAnimation(theme, "ambient");
  const showAmbient = hasAnimation(theme, "ambient") && (ambient.url || !STRIP_ANIMATIONS.includes(ambient.name));
  const shop = () => { setOpen(false); openFestivalLink(navigate, theme.ctaLink); };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-6 animate-in fade-in duration-300" role="dialog" aria-modal="true" aria-label={theme.greeting || theme.name} onClick={() => setOpen(false)}>
      {showAmbient && <FestiveLottie key={ambient.url || ambient.name} url={ambient.url} name={ambient.name} tint={tint} fit="cover" className="pointer-events-none absolute inset-0 opacity-50" />}
      <div className="relative flex max-w-lg flex-col items-center text-center animate-in zoom-in-75 duration-500" onClick={(e) => e.stopPropagation()}>
        {hasAnimation(theme, "intro")
          ? <FestiveLottie key={main.url || main.name} url={main.url} name={main.name} tint={tint} className="h-[min(70vw,340px)] w-[min(70vw,340px)]" fallback={<span className="mb-3 text-8xl">{theme.emoji}</span>} />
          : <span className="mb-3 text-8xl">{theme.emoji}</span>}
        {theme.greeting && <p className="-mt-2 text-2xl font-black leading-snug md:text-3xl" style={{ color: readableColor("#1A1A1A", [c.accent, c.secondary], 4.5) }}>{theme.greeting}</p>}
        <p className="mt-2 text-base font-bold text-white md:text-lg">{theme.headline || theme.name}</p>
        {theme.offerText && <p className="mt-1 text-3xl font-black text-white md:text-4xl">{theme.offerText}</p>}
        <button type="button" onClick={shop} className="mt-5 rounded-full px-8 py-3 text-base font-black shadow-lg transition-transform hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-white" style={{ background: c.accent, color: readableOn(c.accent, c.text) }}>
          {theme.ctaText || "Shop Now"} →
        </button>
      </div>
      <button ref={closeBtn} type="button" onClick={() => setOpen(false)} className="absolute right-5 top-5 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-white" aria-label="Close">
        <X className="h-6 w-6" />
      </button>
    </div>
  );
}
