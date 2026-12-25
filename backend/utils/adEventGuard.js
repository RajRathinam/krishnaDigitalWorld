/**
 * SEC-019: de-duplication for the public ad counters (PATCH /api/advertisements/:id/views and /clicks).
 * One counted view per client IP and ad per VIEW_WINDOW, one counted click per CLICK_WINDOW. Repeats inside the window still
 * answer 200 (the clients ignore the result) but do not change the counters, so a script cannot inflate the numbers or use up
 * maxViews. Kept in memory per server process (same limitation as the rate limiters); old entries are pruned.
 */
export const VIEW_WINDOW_MS = 10 * 60 * 1000;
export const CLICK_WINDOW_MS = 30 * 1000;
const seen = new Map(); // `${type}:${adId}:${ip}` -> timestamp
const MAX_ENTRIES = 20000;

const prune = (now) => {
  if (seen.size < MAX_ENTRIES) return;
  for (const [k, t] of seen) if (now - t > VIEW_WINDOW_MS) seen.delete(k);
  if (seen.size >= MAX_ENTRIES) { // still too many: drop the oldest half
    const keys = [...seen.keys()].slice(0, Math.floor(seen.size / 2));
    keys.forEach((k) => seen.delete(k));
  }
};

/** true = count this event, false = duplicate inside the window (ignore). */
export const shouldCountAdEvent = (type, adId, ip, now = Date.now()) => {
  const windowMs = type === 'click' ? CLICK_WINDOW_MS : VIEW_WINDOW_MS;
  const key = `${type}:${adId}:${ip || 'unknown'}`;
  const last = seen.get(key);
  if (last !== undefined && now - last < windowMs) return false;
  prune(now);
  seen.set(key, now);
  return true;
};

export const _resetAdEventGuard = () => seen.clear(); // tests
