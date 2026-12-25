/**
 * PERF-002: a tiny in-memory cache with an expiry time, for results that are expensive to compute and fine to be a few minutes old
 * (product filter facets, admin statistics). Per server process (not shared between several instances); bounded in size.
 */
export const createTtlCache = ({ ttlMs, maxEntries = 200 } = {}) => {
  const store = new Map(); // key -> { value, expires }
  return {
    get(key, now = Date.now()) {
      const hit = store.get(key);
      if (!hit) return undefined;
      if (hit.expires <= now) { store.delete(key); return undefined; }
      return hit.value;
    },
    set(key, value, now = Date.now()) {
      if (store.size >= maxEntries && !store.has(key)) {
        for (const [k, v] of store) if (v.expires <= now) store.delete(k);
        if (store.size >= maxEntries) store.delete(store.keys().next().value); // drop the oldest
      }
      store.set(key, { value, expires: now + ttlMs });
      return value;
    },
    /** cached value, or compute (once) and cache it */
    async wrap(key, compute) {
      const hit = this.get(key);
      if (hit !== undefined) return hit;
      return this.set(key, await compute());
    },
    clear() { store.clear(); },
    get size() { return store.size; },
  };
};
