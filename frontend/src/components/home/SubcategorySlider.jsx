/**
 * SubcategorySlider — "Quick picks".
 * Every subcategory that has an image, as a round cut-out chip in a
 * sideways-scrolling strip. Links to the filtered product listing.
 */

import { useState } from "react";
import { Link } from "react-router-dom";
import { Skeleton } from "@/components/ui/skeleton";
import { getImageUrl } from "@/lib/utils";
import { SectionHeader } from "./SectionHeader";
import { useScroller } from "./useScroller";
import { useHomeCategories, categorySlug, parseMaybeJson } from "./useHomeData";

const toArray = (v) => {
  const parsed = parseMaybeJson(v, []);
  if (Array.isArray(parsed)) return parsed;
  if (parsed && typeof parsed === "object") return Object.values(parsed);
  return typeof v === "string" && v ? [v] : [];
};

const buildSubcategories = (categories) =>
  categories.flatMap((cat) => {
    const images = parseMaybeJson(cat.subcategoryImages, {}) || {};
    // image keys are not always in the same case as the names
    const byLower = Object.fromEntries(Object.entries(images).map(([k, v]) => [k.trim().toLowerCase(), v]));
    return toArray(cat.subcategories)
      .map((s) => String(s).trim())
      .filter(Boolean)
      .map((name, i) => {
        const image = images[name] || byLower[name.toLowerCase()];
        if (!image) return null;
        return {
          id: `${cat.id}-${i}`,
          name,
          image: getImageUrl(image),
          to: `/products?category=${categorySlug(cat)}&subcategory=${encodeURIComponent(name)}`,
        };
      })
      .filter(Boolean);
  });

/** Cut-out image, or the name's initial when the image cannot be loaded. */
function ChipImage({ src, name }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span className="font-heading text-2xl md:text-4xl font-bold text-accent" aria-hidden="true">
        {name.charAt(0).toUpperCase()}
      </span>
    );
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      className="w-[72%] h-[72%] object-contain transition-transform duration-300 group-hover:scale-110"
      onError={() => setFailed(true)}
    />
  );
}

export function SubcategorySlider() {
  const { categories, loading } = useHomeCategories();
  const { ref, prev, next } = useScroller();
  const subs = buildSubcategories(categories);

  if (!loading && subs.length === 0) return null;

  return (
    <section className="container py-6 md:py-10">
      <div className="rounded-3xl bg-secondary/70 px-4 py-6 md:px-8 md:py-8">
        <SectionHeader eyebrow="Quick picks" title="What are you looking for?" onPrev={prev} onNext={next} />

        <div ref={ref} className="flex gap-4 md:gap-6 overflow-x-auto scrollbar-hide snap-x scroll-smooth pb-1">
          {loading
            ? Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="shrink-0 flex flex-col items-center gap-2">
                  <Skeleton className="w-20 h-20 md:w-28 md:h-28 rounded-full" />
                  <Skeleton className="h-3 w-16 rounded-full" />
                </div>
              ))
            : subs.map((s) => (
                <Link
                  key={s.id}
                  to={s.to}
                  className="group shrink-0 snap-start flex flex-col items-center w-20 md:w-28"
                >
                  <span className="relative flex w-20 h-20 md:w-28 md:h-28 items-center justify-center rounded-full bg-card shadow-sm ring-1 ring-border transition-all duration-300 group-hover:ring-2 group-hover:ring-accent group-hover:shadow-md">
                    <ChipImage src={s.image} name={s.name} />
                  </span>
                  <span className="mt-2 w-full text-center text-xs md:text-sm font-medium text-foreground/80 group-hover:text-foreground line-clamp-2 leading-tight">
                    {s.name}
                  </span>
                </Link>
              ))}
        </div>
      </div>
    </section>
  );
}
