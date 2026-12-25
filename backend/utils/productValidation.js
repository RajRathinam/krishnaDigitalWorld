/**
 * LOG-024: shared checks for product payloads (create, update, stock update).
 */
export const MAX_STOCK_PER_COLOR = 1_000_000;

/**
 * Every colour quantity must be a whole number from 0 to MAX_STOCK_PER_COLOR. Numeric strings ("5") are accepted.
 * @returns {{ ok: true, stock: object } | { ok: false, message: string }}  stock = the same map with real numbers
 */
export const normalizeStockMap = (stock) => {
  if (!stock || typeof stock !== 'object' || Array.isArray(stock)) return { ok: false, message: 'Stock must be an object of colour -> quantity' };
  const out = {};
  for (const [colour, raw] of Object.entries(stock)) {
    const qty = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw;
    if (typeof qty !== 'number' || !Number.isFinite(qty) || !Number.isInteger(qty)) return { ok: false, message: `Stock for "${colour}" must be a whole number` };
    if (qty < 0) return { ok: false, message: `Stock for "${colour}" cannot be negative` };
    if (qty > MAX_STOCK_PER_COLOR) return { ok: false, message: `Stock for "${colour}" is too large` };
    out[colour] = qty;
  }
  return { ok: true, stock: out };
};

/** price >= 0; a discount price (if given) must be between 0 and the price. */
export const checkPricing = (price, discountPrice) => {
  const p = Number(price);
  if (!Number.isFinite(p) || p < 0) return { ok: false, message: 'Price must be a valid positive number' };
  if (discountPrice === null || discountPrice === undefined || discountPrice === '') return { ok: true };
  const d = Number(discountPrice);
  if (!Number.isFinite(d) || d < 0) return { ok: false, message: 'Discount price must be a valid positive number' };
  if (d > p) return { ok: false, message: 'Discount price cannot be higher than the price' };
  return { ok: true };
};

/** Fields a client may never set through the product update endpoint (computed or internal). */
export const PRODUCT_READONLY_FIELDS = ['id', 'rating', 'totalReviews', 'sellerId', 'seller_id', 'createdAt', 'updatedAt', 'created_at', 'updated_at'];
