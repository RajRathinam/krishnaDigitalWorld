// utils/stockService.js
// LOG-002 / LOG-004: one stock implementation for every flow (COD order, PhonePe settlement, cancellations).
//  - Colour resolution: exact key, then case-insensitive key. Without a colour only a single-colour
//    product resolves; a multi-colour product requires a colour (no more "check total, deduct first colour").
//  - deductStock(): locks the product rows (SELECT ... FOR UPDATE, ordered by id to avoid deadlocks),
//    validates ALL lines first and only then writes. Never clamps: insufficient stock throws StockError.
//  - restoreStock(): locked increment used by cancellations.
// Stock stays in products.stock as a JSON object { "<colour>": <qty> } (same format as before).
import { sequelize, Sequelize } from '../models/index.js';
import { parseOrderItems } from './orderStock.js';

export class StockError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = 'StockError';
    this.status = 400;
    this.details = details;
  }
}

export const parseStock = (raw) => {
  let v = raw;
  for (let i = 0; i < 3 && typeof v === 'string'; i++) {
    try { v = JSON.parse(v); } catch { return {}; }
  }
  if (typeof v === 'number') return { _total: v };
  return v && typeof v === 'object' && !Array.isArray(v) ? { ...v } : {};
};

export const resolveStockKey = (stockObj, colorName) => {
  const keys = Object.keys(stockObj || {});
  if (colorName) {
    const c = String(colorName);
    return keys.find((k) => k === c) ?? keys.find((k) => k.toLowerCase() === c.trim().toLowerCase()) ?? null;
  }
  return keys.length === 1 ? keys[0] : null;
};

const label = (name, colorName) => `"${name || 'Product'}"${colorName ? ` (${colorName})` : ''}`;

/**
 * Non-locking availability check for one line (early validation / messages).
 * Returns { ok, key, available, message }.
 */
export const checkItemStock = (product, colorName, quantity) => {
  const stock = parseStock(product?.stock);
  const qty = Number(quantity);
  const key = resolveStockKey(stock, colorName);
  if (key === null) {
    const multi = Object.keys(stock).length > 1;
    return {
      ok: false, key: null, available: 0,
      message: colorName
        ? `${label(product?.name, colorName)} is not available in this colour`
        : multi ? `Please select a colour for "${product?.name || 'this product'}"` : `${label(product?.name)} is out of stock`,
    };
  }
  const available = Number(stock[key]) || 0;
  if (!Number.isInteger(qty) || qty <= 0) {
    return { ok: false, key, available, message: `Invalid quantity for "${product?.name || 'product'}"` };
  }
  if (available < qty) {
    return { ok: false, key, available, message: `${label(product?.name, colorName)} is out of stock. Available: ${available}, Requested: ${qty}` };
  }
  return { ok: true, key, available, message: null };
};

const lockProducts = async (productIds, transaction) => {
  const ids = [...new Set(productIds.map(Number))].filter(Number.isInteger).sort((a, b) => a - b);
  if (!ids.length) return new Map();
  const rows = await sequelize.query(
    `SELECT id, name, stock FROM products WHERE id IN (${ids.map(() => '?').join(',')}) ORDER BY id FOR UPDATE`,
    { replacements: ids, transaction, type: Sequelize.QueryTypes.SELECT },
  );
  return new Map(rows.map((r) => [Number(r.id), r]));
};

const writeStock = (productId, stock, transaction) => {
  const total = Object.values(stock).reduce((s, v) => s + (Number(v) || 0), 0);
  return sequelize.query('UPDATE products SET stock = ?, availability = ? WHERE id = ?', {
    replacements: [JSON.stringify(stock), total > 0 ? 1 : 0, productId],
    transaction,
  });
};

/** Lock, validate every line, then deduct. Throws StockError (nothing written) if any line cannot be fulfilled. */
export const deductStock = async (rawItems, transaction) => {
  if (!transaction) throw new Error('deductStock requires a transaction');
  const items = parseOrderItems(rawItems);
  const rows = await lockProducts(items.map((i) => i.productId), transaction);
  const stocks = new Map();

  for (const item of items) {
    const row = rows.get(Number(item.productId));
    if (!row) {
      throw new StockError(`Product ${item.productId} is no longer available`, { productId: item.productId });
    }
    const id = Number(row.id);
    if (!stocks.has(id)) stocks.set(id, parseStock(row.stock));
    const stock = stocks.get(id);
    const check = checkItemStock({ name: row.name, stock }, item.colorName, item.quantity);
    if (!check.ok) {
      throw new StockError(check.message, { productId: id, colorName: item.colorName || null, available: check.available, requested: Number(item.quantity) });
    }
    stock[check.key] = check.available - Number(item.quantity);
  }

  for (const [id, stock] of stocks) await writeStock(id, stock, transaction);
};

/** Lock and add the items' quantities back (cancellations). Missing products are skipped with a warning. */
export const restoreStock = async (rawItems, transaction) => {
  if (!transaction) throw new Error('restoreStock requires a transaction');
  const items = parseOrderItems(rawItems);
  const rows = await lockProducts(items.map((i) => i.productId), transaction);
  const stocks = new Map();

  for (const item of items) {
    const row = rows.get(Number(item.productId));
    const qty = Number(item.quantity) || 0;
    if (!row || qty <= 0) {
      if (!row) console.warn(`⚠️  restoreStock: product ${item.productId} not found — ${qty} unit(s) not restored`);
      continue;
    }
    const id = Number(row.id);
    if (!stocks.has(id)) stocks.set(id, parseStock(row.stock));
    const stock = stocks.get(id);
    let key = resolveStockKey(stock, item.colorName);
    if (key === null) {
      // legacy order lines: unknown colour → re-create that colour key; no colour → first key
      key = item.colorName ? String(item.colorName) : (Object.keys(stock)[0] ?? 'default');
      console.warn(`⚠️  restoreStock: product ${id} colour "${item.colorName || ''}" not found, restored to "${key}"`);
    }
    stock[key] = (Number(stock[key]) || 0) + qty;
  }

  for (const [id, stock] of stocks) await writeStock(id, stock, transaction);
};
