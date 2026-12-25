/**
 * ProductShowcase — "Top picks": featured products in a full grid,
 * a calmer counterpoint to the scrolling rails around it.
 */

import { ProductCard } from "@/components/product/ProductCard";
import { Skeleton } from "@/components/ui/skeleton";
import { SectionHeader } from "./SectionHeader";
import { useHomeProducts } from "./useHomeData";

export function ProductShowcase() {
  const { items, loading } = useHomeProducts("featured");

  if (!loading && items.length === 0) return null;

  // keep complete rows of four (which are also complete rows of two)
  const count = items.length >= 4 ? Math.min(8, items.length - (items.length % 4)) : items.length;
  const products = items.slice(0, count);

  return (
    <section className="container py-8 md:py-12">
      <SectionHeader
        eyebrow="Top picks"
        title="Featured for you"
        subtitle="Products our team recommends right now."
        action={{ to: "/products", label: "Shop all" }}
      />
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
        {loading
          ? Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="space-y-3">
                <Skeleton className="w-full aspect-square rounded-xl" />
                <Skeleton className="h-4 w-4/5 rounded-full" />
                <Skeleton className="h-4 w-1/2 rounded-full" />
              </div>
            ))
          : products.map((product, i) => <ProductCard key={product.id ?? i} product={product} />)}
      </div>
    </section>
  );
}
