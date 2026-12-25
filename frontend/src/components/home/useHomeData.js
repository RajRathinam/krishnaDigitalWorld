/**
 * Shared data hooks for the home page.
 *
 * Several sections read the same endpoint (the hero's deal tile and the
 * Deal of the Day rail, for example). Requests are cached per key for the
 * lifetime of the page so each endpoint is fetched once.
 */

import { useEffect, useState } from "react";
import { productApi, categoryApi } from "@/services/api";

const cache = new Map();

const load = (key, fetcher) => {
  if (!cache.has(key)) {
    const promise = fetcher().catch((err) => {
      cache.delete(key); // allow a retry on the next mount
      throw err;
    });
    cache.set(key, promise);
  }
  return cache.get(key);
};

/** Normalise the many response shapes the product endpoints return. */
export const toList = (res) => {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.data)) return res.data;
  if (Array.isArray(res?.products)) return res.products;
  if (Array.isArray(res?.data?.data)) return res.data.data;
  if (Array.isArray(res?.data?.products)) return res.data.products;
  return [];
};

const parseMaybeJson = (value, fallback) => {
  if (value && typeof value === "object") return value;
  if (typeof value !== "string" || !value) return fallback;
  try {
    return JSON.parse(value.replace(/\\"/g, '"').replace(/\\\\/g, "\\"));
  } catch {
    return fallback;
  }
};

/** First image of a product, as a raw path (pass through getImageUrl). */
export const firstProductImage = (p) => {
  if (!p) return null;
  const pick = (img) => (typeof img === "string" ? img : img?.url) || null;
  const colors = parseMaybeJson(p.colorsAndImages, {});
  for (const key of Object.keys(colors || {})) {
    const imgs = colors[key];
    if (Array.isArray(imgs) && imgs.length) {
      const url = pick(imgs[0]);
      if (url) return url;
    }
  }
  const images = parseMaybeJson(p.images, []);
  if (Array.isArray(images) && images.length) return pick(images[0]);
  return pick(p.featuredImage) || pick(p.image);
};

const PRODUCT_SOURCES = {
  deals: () => productApi.getDealOfTheDay(10),
  bestSellers: () => productApi.getBestSellers(10),
  featured: () => productApi.getFeaturedProducts(8),
  newArrivals: () => productApi.getNewArrivals(10),
};

/** Products for one home section: { items, loading, error }. */
export function useHomeProducts(source) {
  const [state, setState] = useState({ items: [], loading: true, error: null });

  useEffect(() => {
    let alive = true;
    load(`products:${source}`, PRODUCT_SOURCES[source])
      .then((res) => alive && setState({ items: toList(res), loading: false, error: null }))
      .catch((error) => alive && setState({ items: [], loading: false, error }));
    return () => {
      alive = false;
    };
  }, [source]);

  return state;
}

/** Active categories: { categories, loading, error }. */
export function useHomeCategories() {
  const [state, setState] = useState({ categories: [], loading: true, error: null });

  useEffect(() => {
    let alive = true;
    load("categories", () => categoryApi.getCategories())
      .then((res) => {
        if (!alive) return;
        const list = toList(res).filter((c) => c.isActive !== false);
        setState({ categories: list, loading: false, error: null });
      })
      .catch((error) => alive && setState({ categories: [], loading: false, error }));
    return () => {
      alive = false;
    };
  }, []);

  return state;
}

export const categorySlug = (cat) =>
  cat.slug || cat.name?.toLowerCase().replace(/\s+/g, "-") || "";

export { parseMaybeJson };
