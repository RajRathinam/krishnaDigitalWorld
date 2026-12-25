import { GiftCadre } from '../models/index.js';

/** The cadres used until the admin saves others (also what the first visit of the admin page stores). */
export const DEFAULT_CADRES = [
  { code: 'Basic', name: 'Basic', maxAmount: 5000 },
  { code: 'Economy', name: 'Economy', maxAmount: 10000 },
  { code: 'Standard', name: 'Standard', maxAmount: 25000 },
  { code: 'Premium', name: 'Premium', maxAmount: 50000 },
  { code: 'Elite', name: 'Elite', maxAmount: 75000 },
  { code: 'Luxury', name: 'Luxury', maxAmount: 100000 },
  { code: 'Platinum', name: 'Platinum', maxAmount: null },
];

export const MAX_CADRES = 20;
export const CADRE_NAME_MAX = 60;
const MAX_LIMIT = 10000000; // same ceiling as a purchase amount (utils/giftQr.js)

const isMissingTable = (e) => (e?.original?.code || e?.code) === 'ER_NO_SUCH_TABLE' || /doesn't exist/i.test(e?.message || '');

/** lowest range first, the one without an upper limit last; minAmount = where the cadre below ends (0 for the first) */
export const withRanges = (rows) => {
  const list = rows.map((r) => {
    const { id = null, code, name, maxAmount } = typeof r.get === 'function' ? r.get({ plain: true }) : r;
    return { id, code, name, maxAmount: maxAmount === null || maxAmount === undefined ? null : Number(maxAmount) };
  });
  list.sort((a, b) => (a.maxAmount ?? Infinity) - (b.maxAmount ?? Infinity));
  return list.map((c, i) => ({ ...c, minAmount: i === 0 ? 0 : list[i - 1].maxAmount }));
};

/** the cadres in force; the defaults while the master is still empty or its table is missing */
export const loadCadres = async (transaction) => {
  try {
    const rows = await GiftCadre.findAll(transaction ? { transaction } : {});
    return withRanges(rows.length ? rows : DEFAULT_CADRES);
  } catch (e) {
    if (isMissingTable(e)) return withRanges(DEFAULT_CADRES);
    throw e;
  }
};

/** "Up to ₹5,000" includes 5,000 itself. One rule for online orders and the store QR. */
export const cadreForAmount = (cadres, amount) => {
  const n = parseFloat(amount) || 0;
  return cadres.find((c) => c.maxAmount === null || n <= c.maxAmount) || cadres[cadres.length - 1];
};

/** QR / gifts.cadre code for a new cadre: from its name, never one that was taken */
export const newCadreCode = (name, taken) => {
  const base = String(name).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'Cadre';
  const used = new Set([...taken].map((c) => String(c).toLowerCase()));
  let code = base;
  for (let i = 2; used.has(code.toLowerCase()); i++) code = `${base}-${i}`;
  return code;
};

/**
 * Checks what the admin page sends: the complete list of cadres plus the removed ones.
 *   cadres:  [{ key, id | null, name, maxAmount | null }]     key = any text that is unique in this request
 *   removed: [{ id, moveTo: key | null }]                     moveTo = the cadre that takes over its gifts
 * Returns { error } or { cadres, removed } with cleaned values.
 */
export const validateCadres = (body = {}) => {
  const { cadres: rawCadres, removed: rawRemoved = [] } = body || {};
  if (!Array.isArray(rawCadres) || !Array.isArray(rawRemoved)) return { error: 'Send the list of cadres.' };
  if (rawCadres.length < 1) return { error: 'Keep at least one cadre.' };
  if (rawCadres.length > MAX_CADRES) return { error: `At most ${MAX_CADRES} cadres are possible.` };

  const cadres = [];
  const keys = new Set(); const names = new Set(); const limits = new Set(); const ids = new Set();
  for (const c of rawCadres) {
    const name = String(c?.name ?? '').trim().replace(/\s+/g, ' ');
    if (!name) return { error: 'Every cadre needs a name.' };
    if (name.length > CADRE_NAME_MAX) return { error: `A cadre name can be at most ${CADRE_NAME_MAX} characters.` };
    if (names.has(name.toLowerCase())) return { error: `Two cadres are named "${name}".` };
    names.add(name.toLowerCase());

    const open = c.maxAmount === null || c.maxAmount === undefined || c.maxAmount === '';
    const maxAmount = open ? null : Math.round(Number(c.maxAmount) * 100) / 100;
    if (!open && (!Number.isFinite(maxAmount) || maxAmount <= 0 || maxAmount > MAX_LIMIT)) return { error: `"${name}": the upper limit must be an amount from 1 to 1,00,00,000.` };
    if (limits.has(maxAmount)) return { error: open ? 'Only the highest cadre can be without an upper limit.' : `Two cadres have the same upper limit (₹${maxAmount.toLocaleString('en-IN')}).` };
    limits.add(maxAmount);

    const id = c.id === null || c.id === undefined ? null : Number(c.id);
    const key = String(c.key ?? '');
    if ((id !== null && (!Number.isInteger(id) || ids.has(id))) || !key || keys.has(key)) return { error: 'The list of cadres is not valid. Reload the page and try again.' };
    if (id !== null) ids.add(id);
    keys.add(key);
    cadres.push({ key, id, name, maxAmount });
  }
  if (!limits.has(null)) return { error: 'Leave the upper limit of the highest cadre empty, so that every bill amount belongs to a cadre.' };

  const removed = [];
  for (const r of rawRemoved) {
    const id = Number(r?.id);
    if (!Number.isInteger(id) || ids.has(id)) return { error: 'The list of cadres is not valid. Reload the page and try again.' };
    ids.add(id);
    const moveTo = r.moveTo ? String(r.moveTo) : null;
    if (moveTo && !keys.has(moveTo)) return { error: 'Choose an existing cadre for the gifts of a removed cadre.' };
    removed.push({ id, moveTo });
  }
  return { cadres, removed };
};
