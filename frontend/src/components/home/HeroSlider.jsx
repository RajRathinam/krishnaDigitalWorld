/**
 * HeroSlider — bento hero.
 *
 * Left: full-bleed banner carousel (admin hero slides, 2:1 artwork with the
 * copy usually baked into the image). Right: two live tiles — today's deals
 * with a midnight countdown, and new arrivals — each showing a real product.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ChevronLeft, ChevronRight, Clock, Sparkles } from "lucide-react";
import { heroSliderApi } from "@/services/api";
import { cn, getImageUrl } from "@/lib/utils";
import { useHomeProducts, firstProductImage } from "./useHomeData";
import { useMidnightCountdown, pad2 } from "./useCountdown";

const AUTO_PLAY_MS = 5500;

const DEFAULT_SLIDES = [
  { id: "def-1", image: "/hero-slider/sk_home_appliances.png", ctaLink: "/products", title: "" },
  { id: "def-2", image: "/hero-slider/sk_Electronics.png", ctaLink: "/products", title: "" },
  { id: "def-3", image: "/hero-slider/sk_Furiture.png", ctaLink: "/products", title: "" },
];

const slideSrc = (s) => (s.image?.startsWith("/hero-slider/") ? s.image : getImageUrl(s.image));

/* ── Banner carousel ─────────────────────────────────────────────────────── */
function BannerCarousel() {
  const [slides, setSlides] = useState(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchX = useRef(null);

  useEffect(() => {
    let alive = true;
    heroSliderApi
      .getSliders()
      .then((res) => alive && setSlides(res?.success && res.data?.length ? res.data : DEFAULT_SLIDES))
      .catch(() => alive && setSlides(DEFAULT_SLIDES));
    return () => {
      alive = false;
    };
  }, []);

  const total = slides?.length ?? 0;
  const go = useCallback((i) => total && setIndex(((i % total) + total) % total), [total]);

  useEffect(() => {
    if (paused || total < 2) return;
    const id = setTimeout(() => go(index + 1), AUTO_PLAY_MS);
    return () => clearTimeout(id);
  }, [index, paused, total, go]);

  if (!slides) {
    return <div className="w-full aspect-[2/1] rounded-2xl bg-muted animate-pulse" />;
  }

  const onTouchStart = (e) => (touchX.current = e.touches[0].clientX);
  const onTouchEnd = (e) => {
    if (touchX.current == null) return;
    const dx = e.changedTouches[0].clientX - touchX.current;
    if (Math.abs(dx) > 40) go(index + (dx < 0 ? 1 : -1));
    touchX.current = null;
  };

  return (
    <div
      className="group relative w-full aspect-[2/1] rounded-2xl overflow-hidden bg-muted shadow-sm"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      aria-roledescription="carousel"
    >
      {slides.map((s, i) => {
        const active = i === index;
        const hasCopy = Boolean(s.title?.trim());
        return (
          <Link
            key={s.id ?? i}
            to={s.ctaLink || "/products"}
            tabIndex={active ? 0 : -1}
            aria-hidden={!active}
            aria-label={s.title || `Banner ${i + 1}`}
            className={cn(
              "absolute inset-0 transition-[opacity,transform] duration-700 ease-out",
              active ? "opacity-100 scale-100 z-10" : "opacity-0 scale-[1.03] z-0 pointer-events-none"
            )}
          >
            <img
              src={slideSrc(s)}
              alt={s.title || ""}
              loading={i === 0 ? "eager" : "lazy"}
              className="absolute inset-0 w-full h-full object-cover"
            />
            {hasCopy && (
              <>
                <div className="absolute inset-0 bg-gradient-to-r from-black/70 via-black/30 to-transparent" />
                <div className="absolute inset-y-0 left-0 flex flex-col justify-center p-5 sm:p-8 md:p-12 max-w-[70%] md:max-w-[55%]">
                  {s.accent && (
                    <span className="self-start mb-2 md:mb-3 rounded-full bg-accent px-3 py-1 text-[10px] md:text-xs font-bold uppercase tracking-wider text-accent-foreground">
                      {s.accent}
                    </span>
                  )}
                  <h2 className="font-heading text-xl sm:text-3xl md:text-5xl font-bold leading-[1.05] text-white">
                    {s.title}
                  </h2>
                  {s.subtitle && (
                    <p className="hidden sm:block mt-2 md:mt-3 text-sm md:text-base text-white/80">{s.subtitle}</p>
                  )}
                  {s.cta && (
                    <span className="mt-3 md:mt-6 self-start inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 md:px-6 md:py-3 text-xs md:text-sm font-semibold text-primary">
                      {s.cta} <ArrowRight className="w-4 h-4" />
                    </span>
                  )}
                </div>
              </>
            )}
          </Link>
        );
      })}

      {total > 1 && (
        <>
          <button
            type="button"
            onClick={() => go(index - 1)}
            aria-label="Previous banner"
            className="hidden md:flex absolute left-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 items-center justify-center rounded-full bg-white/90 text-primary shadow-md opacity-0 group-hover:opacity-100 transition-opacity hover:bg-white"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => go(index + 1)}
            aria-label="Next banner"
            className="hidden md:flex absolute right-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 items-center justify-center rounded-full bg-white/90 text-primary shadow-md opacity-0 group-hover:opacity-100 transition-opacity hover:bg-white"
          >
            <ChevronRight className="w-5 h-5" />
          </button>

          <div className="absolute bottom-2.5 md:bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 rounded-full bg-black/25 backdrop-blur-sm px-2.5 py-1.5">
            {slides.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => go(i)}
                aria-label={`Go to banner ${i + 1}`}
                aria-current={i === index}
                className={cn(
                  "h-1.5 rounded-full transition-all duration-300",
                  i === index ? "w-6 bg-accent" : "w-1.5 bg-white/70 hover:bg-white"
                )}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* ── Side tiles ──────────────────────────────────────────────────────────── */
function TileImage({ product, className }) {
  const src = firstProductImage(product);
  if (!src) return null;
  return (
    <div
      className={cn(
        "absolute right-3 bottom-3 md:right-4 md:bottom-4 w-[42%] max-w-[150px] aspect-square rounded-xl bg-white p-2 shadow-lg",
        "transition-transform duration-500 group-hover:-translate-y-1 group-hover:rotate-[-2deg]",
        className
      )}
    >
      <img
        src={getImageUrl(src)}
        alt=""
        loading="lazy"
        className="w-full h-full object-contain"
        onError={(e) => (e.currentTarget.parentElement.style.display = "none")}
      />
    </div>
  );
}

function DealTile() {
  const { items } = useHomeProducts("deals");
  const { hours, minutes, seconds } = useMidnightCountdown();
  const maxOff = items.reduce((m, p) => Math.max(m, Math.round(Number(p.discountPercentage) || 0)), 0);

  return (
    <Link
      to="/deals"
      className="group relative flex flex-col overflow-hidden rounded-2xl bg-primary p-4 md:p-5 text-primary-foreground min-h-[170px] lg:min-h-0"
    >
      <div
        className="absolute -right-10 -top-10 w-40 h-40 rounded-full bg-accent/20 blur-2xl"
        aria-hidden="true"
      />
      <p className="relative flex items-center gap-1.5 text-[10px] md:text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">
        <Clock className="w-3.5 h-3.5" /> Deal of the day
      </p>
      <h3 className="relative mt-1 font-heading text-lg md:text-2xl font-bold leading-tight">
        {maxOff > 0 ? (
          <>
            Up to <span className="text-accent">{maxOff}% off</span>
          </>
        ) : (
          "Today's Deals"
        )}
      </h3>
      <div className="relative mt-2 md:mt-3 flex items-center gap-1 font-heading tabular-nums" aria-label="Time left today">
        {[hours, minutes, seconds].map((v, i) => (
          <span key={i} className="flex items-center gap-1">
            <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-sm md:text-base font-semibold">{pad2(v)}</span>
            {i < 2 && <span className="text-white/40">:</span>}
          </span>
        ))}
      </div>
      <span className="relative mt-auto pt-3 inline-flex items-center gap-1 text-xs md:text-sm font-semibold text-white/90 group-hover:text-accent transition-colors">
        Shop deals <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
      </span>
      <TileImage product={items[0]} className="hidden sm:block" />
    </Link>
  );
}

function NewArrivalsTile() {
  const { items } = useHomeProducts("newArrivals");

  return (
    <Link
      to="/new-arrivals"
      className="group relative flex flex-col overflow-hidden rounded-2xl bg-accent p-4 md:p-5 text-accent-foreground min-h-[170px] lg:min-h-0"
    >
      <div className="absolute -left-8 -bottom-12 w-40 h-40 rounded-full bg-white/30 blur-2xl" aria-hidden="true" />
      <p className="relative flex items-center gap-1.5 text-[10px] md:text-[11px] font-semibold uppercase tracking-[0.16em] text-primary/70">
        <Sparkles className="w-3.5 h-3.5" /> Just landed
      </p>
      <h3 className="relative mt-1 font-heading text-lg md:text-2xl font-bold leading-tight">New Arrivals</h3>
      <p className="relative mt-1 text-xs md:text-sm text-primary/70 max-w-[55%] hidden sm:block">
        The latest additions to our store
      </p>
      <span className="relative mt-auto pt-3 inline-flex items-center gap-1 text-xs md:text-sm font-semibold">
        Explore <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
      </span>
      <TileImage product={items[0]} className="hidden sm:block" />
    </Link>
  );
}

/* ── Hero ────────────────────────────────────────────────────────────────── */
export function HeroSlider() {
  return (
    <section className="container pt-3 md:pt-6">
      <div className="grid gap-3 md:gap-4 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_380px]">
        <BannerCarousel />
        <div className="grid grid-cols-2 lg:grid-cols-1 lg:grid-rows-2 gap-3 md:gap-4">
          <DealTile />
          <NewArrivalsTile />
        </div>
      </div>
    </section>
  );
}
