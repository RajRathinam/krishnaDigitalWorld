/**
 * ProductRail — a horizontally scrolling row of ProductCards with a shared
 * section header. Used by Best Sellers and New Arrivals.
 *
 * The section hides itself when the endpoint returns nothing, so an empty
 * list never leaves a bare heading on the page.
 */

import { ProductCard } from "@/components/product/ProductCard";
import { Skeleton } from "@/components/ui/skeleton";
import { SectionHeader } from "./SectionHeader";
import { useHomeProducts } from "./useHomeData";
import { useScroller } from "./useScroller";

const idOf = (p) => String(p.id ?? p._id ?? p.slug);

export function ProductRail({ source, exclude, eyebrow, title, subtitle, action, ranked = false, limit = 10 }) {
  const { items, loading: loadingMain } = useHomeProducts(source);
  // Products already shown by another section are skipped, as long as enough remain to fill a row.
  const { items: shown, loading: loadingExcluded } = useHomeProducts(exclude || source);
  const { ref, prev, next } = useScroller();
  const loading = loadingMain || (exclude && loadingExcluded);

  if (!loading && items.length === 0) return null;

  let products = items;
  if (exclude) {
    const seen = new Set(shown.map(idOf));
    const fresh = items.filter((p) => !seen.has(idOf(p)));
    if (fresh.length >= 4) products = fresh;
  }
  products = products.slice(0, limit);

  return (
    <section className="container py-8 md:py-12">
      <SectionHeader
        eyebrow={eyebrow}
        title={title}
        subtitle={subtitle}
        action={action}
        onPrev={prev}
        onNext={next}
      />

      <div
        ref={ref}
        className="flex gap-3 md:gap-4 overflow-x-auto scrollbar-hide snap-x snap-mandatory scroll-smooth -mx-4 px-4 md:mx-0 md:px-0 pt-3 pb-2"
      >
        {loading
          ? Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="shrink-0 w-[46%] sm:w-[31%] lg:w-[calc(20%-13px)] space-y-3">
                <Skeleton className="w-full aspect-square rounded-xl" />
                <Skeleton className="h-4 w-4/5 rounded-full" />
                <Skeleton className="h-4 w-1/2 rounded-full" />
              </div>
            ))
          : products.map((product, i) => (
              <div
                key={product.id ?? i}
                className="relative shrink-0 snap-start w-[46%] sm:w-[31%] lg:w-[calc(20%-13px)]"
              >
                {ranked && i < 3 && (
                  <span
                    className="pointer-events-none absolute -top-3 left-1/2 -translate-x-1/2 z-20 whitespace-nowrap inline-flex items-center rounded-full bg-primary px-2.5 py-1 text-[10px] font-bold tracking-wide text-accent shadow-md"
                    aria-label={`Rank ${i + 1}`}
                  >
                    #{i + 1} BESTSELLER
                  </span>
                )}
                <ProductCard product={product} />
              </div>
            ))}
      </div>
    </section>
  );
}
