/**
 * DealOfTheDay — charcoal band with a midnight countdown on the left and a
 * scrolling row of today's deal products on the right.
 */

import { Link } from "react-router-dom";
import { ArrowRight, ChevronLeft, ChevronRight, Zap } from "lucide-react";
import { ProductCard } from "@/components/product/ProductCard";
import { Skeleton } from "@/components/ui/skeleton";
import { useHomeProducts } from "./useHomeData";
import { useMidnightCountdown, pad2 } from "./useCountdown";
import { useScroller } from "./useScroller";

function TimeBlock({ value, label }) {
  return (
    <div className="flex flex-col items-center">
      <span className="flex w-12 h-12 md:w-16 md:h-16 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/10 font-heading text-xl md:text-3xl font-bold tabular-nums text-white">
        {pad2(value)}
      </span>
      <span className="mt-1.5 text-[10px] uppercase tracking-[0.14em] text-white/50">{label}</span>
    </div>
  );
}

export function DealOfTheDay() {
  const { items, loading } = useHomeProducts("deals");
  const { hours, minutes, seconds } = useMidnightCountdown();
  const { ref, prev, next } = useScroller();

  if (!loading && items.length === 0) return null;

  return (
    <section className="container py-8 md:py-12">
      <div className="relative overflow-hidden rounded-3xl bg-primary">
        <div className="pointer-events-none absolute -left-24 -top-24 w-72 h-72 rounded-full bg-accent/25 blur-3xl" aria-hidden="true" />
        <div className="pointer-events-none absolute right-0 bottom-0 w-96 h-48 rounded-full bg-accent/10 blur-3xl" aria-hidden="true" />

        <div className="relative grid lg:grid-cols-[280px_minmax(0,1fr)] xl:grid-cols-[320px_minmax(0,1fr)] gap-6 lg:gap-8 p-5 md:p-8">
          {/* Intro + countdown */}
          <div className="flex flex-col">
            <span className="self-start inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-accent-foreground">
              <Zap className="w-3.5 h-3.5" /> Deal of the day
            </span>
            <h2 className="mt-3 font-heading text-2xl md:text-4xl font-bold leading-[1.05] text-white">
              Today only.
              <br />
              <span className="text-accent">Ends at midnight.</span>
            </h2>
            <p className="mt-2 md:mt-3 text-sm text-white/60">Handpicked offers, refreshed every day.</p>

            <div className="mt-4 md:mt-5 flex items-start gap-2" role="timer" aria-label="Time left in today's deals">
              <TimeBlock value={hours} label="Hrs" />
              <span className="pt-2.5 md:pt-4 text-xl font-bold text-white/30">:</span>
              <TimeBlock value={minutes} label="Min" />
              <span className="pt-2.5 md:pt-4 text-xl font-bold text-white/30">:</span>
              <TimeBlock value={seconds} label="Sec" />
            </div>

            <div className="mt-5 lg:mt-auto flex items-center gap-2">
              <Link
                to="/deals"
                className="group inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-primary transition-colors hover:bg-accent"
              >
                See all deals <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
              <div className="hidden md:flex items-center gap-1.5 ml-auto lg:ml-2">
                <button
                  type="button"
                  onClick={prev}
                  aria-label="Scroll deals left"
                  className="w-10 h-10 rounded-full border border-white/20 text-white flex items-center justify-center hover:bg-white hover:text-primary transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={next}
                  aria-label="Scroll deals right"
                  className="w-10 h-10 rounded-full border border-white/20 text-white flex items-center justify-center hover:bg-white hover:text-primary transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Products */}
          <div
            ref={ref}
            className="flex gap-3 md:gap-4 overflow-x-auto scrollbar-hide snap-x snap-mandatory scroll-smooth -mx-5 px-5 md:mx-0 md:px-0"
          >
            {loading
              ? Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="shrink-0 w-[60%] sm:w-[40%] xl:w-[calc(25%-12px)] aspect-[3/4] rounded-xl bg-white/10" />
                ))
              : items.map((product, i) => (
                  <div key={product.id ?? i} className="shrink-0 snap-start w-[60%] sm:w-[40%] md:w-[31%] xl:w-[calc(25%-12px)]">
                    <ProductCard product={product} />
                  </div>
                ))}
          </div>
        </div>
      </div>
    </section>
  );
}
