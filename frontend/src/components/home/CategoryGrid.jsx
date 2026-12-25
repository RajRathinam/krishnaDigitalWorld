/**
 * CategoryGrid — "Shop by category".
 * Every active category as a tall photo tile in one row: the row fills the
 * width on desktop and scrolls sideways when there are more tiles than fit,
 * so no count of categories leaves an orphan tile.
 */

import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { getImageUrl } from "@/lib/utils";
import { SectionHeader } from "./SectionHeader";
import { useScroller } from "./useScroller";
import { useHomeCategories, categorySlug, parseMaybeJson } from "./useHomeData";

const TILE = "shrink-0 snap-start w-[42%] sm:w-[30%] md:w-[23%] lg:w-auto lg:flex-1 lg:min-w-[15%]";

const subCount = (cat) => {
  const subs = parseMaybeJson(cat.subcategories, []);
  return Array.isArray(subs) ? subs.filter((s) => String(s).trim()).length : 0;
};

function CategoryTile({ cat }) {
  const count = subCount(cat);
  return (
    <Link
      to={`/category/${categorySlug(cat)}`}
      aria-label={`Shop ${cat.name}`}
      className={`group relative block aspect-[3/4] overflow-hidden rounded-2xl bg-muted ${TILE}`}
    >
      {cat.image ? (
        <img
          src={getImageUrl(cat.image)}
          alt=""
          loading="lazy"
          className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
          onError={(e) => (e.currentTarget.style.display = "none")}
        />
      ) : (
        <div className="absolute inset-0 bg-gradient-to-br from-accent/40 to-accent/10" />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />

      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-3 md:p-4">
        <div className="min-w-0">
          <h3 className="font-heading text-base md:text-lg font-semibold text-white leading-tight">{cat.name}</h3>
          {count > 0 && (
            <p className="mt-0.5 text-[11px] md:text-xs text-white/70">
              {count} {count === 1 ? "type" : "types"}
            </p>
          )}
        </div>
        <span className="flex w-8 h-8 shrink-0 items-center justify-center rounded-full bg-white/95 text-primary transition-all duration-300 group-hover:bg-accent group-hover:rotate-45">
          <ArrowUpRight className="w-4 h-4" />
        </span>
      </div>
    </Link>
  );
}

export function CategoryGrid() {
  const { categories, loading, error } = useHomeCategories();
  const { ref, prev, next } = useScroller();

  if (!loading && (error || categories.length === 0)) return null;

  return (
    <section className="container py-8 md:py-12">
      <SectionHeader
        eyebrow="Shop by category"
        title="Everything for your home"
        subtitle="Appliances, electronics, furniture and more — all under one roof."
        action={{ to: "/products", label: "All products" }}
        onPrev={categories.length > 6 ? prev : undefined}
        onNext={categories.length > 6 ? next : undefined}
      />

      <div
        ref={ref}
        className="flex gap-3 md:gap-4 overflow-x-auto scrollbar-hide snap-x snap-mandatory scroll-smooth -mx-4 px-4 md:mx-0 md:px-0"
      >
        {loading
          ? Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className={`aspect-[3/4] rounded-2xl ${TILE}`} />)
          : categories.map((cat, i) => <CategoryTile key={cat.id ?? i} cat={cat} />)}
      </div>
    </section>
  );
}
