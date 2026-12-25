/**
 * BrandShowcase — one continuous marquee of brand logos.
 * Logos sit muted and come to full colour on hover; the strip pauses on hover.
 */

import { useEffect, useState } from "react";
import { brandApi } from "@/services/api";
import { getImageUrl } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { toList } from "./useHomeData";

function Logo({ brand }) {
  const [failed, setFailed] = useState(false);
  return (
    <div
      className="group/logo flex h-16 w-32 md:h-20 md:w-40 shrink-0 items-center justify-center rounded-xl bg-card px-4 ring-1 ring-border transition-all duration-300 hover:ring-accent hover:shadow-md"
      title={brand.name}
    >
      {failed ? (
        <span className="font-heading text-sm md:text-base font-semibold text-foreground/60 text-center leading-tight line-clamp-2 group-hover/logo:text-foreground">
          {brand.name}
        </span>
      ) : (
        <img
          src={getImageUrl(brand.logo)}
          alt={brand.name}
          className="max-h-[60%] max-w-full object-contain grayscale opacity-70 transition-all duration-300 group-hover/logo:grayscale-0 group-hover/logo:opacity-100"
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}

export function BrandShowcase() {
  const [brands, setBrands] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    brandApi
      .getBrands()
      .then((res) => alive && setBrands(toList(res).filter((b) => b.isActive !== false && b.logo)))
      .catch(() => alive && setBrands([]))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  if (!loading && brands.length === 0) return null;

  // Two copies back to back; the track moves by exactly one copy for a seamless loop.
  const duration = Math.max(25, brands.length * 3);

  return (
    <section className="py-8 md:py-12">
      <div className="container">
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-1 mb-5 md:mb-7">
          <div>
            <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-600 mb-1.5">
              <span className="inline-block w-5 h-px bg-current" aria-hidden="true" />
              Our brands
            </p>
            <h2 className="font-heading text-2xl md:text-[2rem] font-bold tracking-tight leading-tight">
              Trusted names, genuine products
            </h2>
          </div>
          {!loading && (
            <p className="text-sm text-muted-foreground">
              <span className="font-semibold text-foreground">{brands.length}</span> brands in store
            </p>
          )}
        </div>
      </div>

      <div className="relative overflow-hidden group/marquee">
        {loading ? (
          <div className="container flex gap-4">
            {Array.from({ length: 7 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-32 md:h-20 md:w-40 shrink-0 rounded-xl" />
            ))}
          </div>
        ) : (
          <div
            className="flex w-max gap-4 py-1 animate-[home-marquee_linear_infinite] group-hover/marquee:[animation-play-state:paused] motion-reduce:animate-none"
            style={{ animationDuration: `${duration}s` }}
          >
            {[0, 1].map((copy) => (
              <div key={copy} className="flex gap-4" aria-hidden={copy === 1}>
                {brands.map((b) => (
                  <Logo key={`${copy}-${b.id}`} brand={b} />
                ))}
              </div>
            ))}
          </div>
        )}
        <div className="pointer-events-none absolute inset-y-0 left-0 w-12 md:w-32 bg-gradient-to-r from-background to-transparent" />
        <div className="pointer-events-none absolute inset-y-0 right-0 w-12 md:w-32 bg-gradient-to-l from-background to-transparent" />
      </div>

      <style>{`
        @keyframes home-marquee {
          from { transform: translateX(0); }
          to   { transform: translateX(calc(-50% - 0.5rem)); }
        }
      `}</style>
    </section>
  );
}
