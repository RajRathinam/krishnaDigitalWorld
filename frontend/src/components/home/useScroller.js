import { useCallback, useRef } from "react";

/** Ref + prev/next handlers for a horizontal scroll strip. */
export function useScroller() {
  const ref = useRef(null);

  const scrollBy = useCallback((dir) => {
    const el = ref.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: "smooth" });
  }, []);

  return {
    ref,
    prev: useCallback(() => scrollBy(-1), [scrollBy]),
    next: useCallback(() => scrollBy(1), [scrollBy]),
  };
}
