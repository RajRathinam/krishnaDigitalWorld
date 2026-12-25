// Gift cadre helpers (backend: utils/giftHelper.js, /api/gifts/cadres)

export const rupees = (n) => `₹${Number(n).toLocaleString("en-IN")}`;

/** "Up to ₹5,000", "₹5,000 - ₹10,000", "Above ₹1,00,000" (the upper amount belongs to the cadre, the lower one does not) */
export const cadreRange = ({ minAmount, maxAmount }) => {
    if (maxAmount === null || maxAmount === undefined) return minAmount ? `Above ${rupees(minAmount)}` : "Any amount";
    return minAmount ? `${rupees(minAmount)} - ${rupees(maxAmount)}` : `Up to ${rupees(maxAmount)}`;
};

const limitOf = (row) => (String(row.maxAmount).trim() === "" ? Infinity : Number(row.maxAmount));

/** where an edited row starts: the highest upper limit below its own */
export const startsAbove = (rows, row) => {
    const own = limitOf(row);
    return rows.map(limitOf).filter((n) => Number.isFinite(n) && n < own).reduce((a, b) => Math.max(a, b), 0);
};

/** removes a row; when it was the one without an upper limit, the highest remaining cadre becomes open-ended */
export const removeRow = (rows, key) => {
    const gone = rows.find((r) => r.key === key);
    const rest = rows.filter((r) => r.key !== key);
    if (!gone || !rest.length || limitOf(gone) !== Infinity || rest.some((r) => limitOf(r) === Infinity)) return rest;
    const top = rest.reduce((a, b) => (limitOf(b) > limitOf(a) ? b : a));
    return rest.map((r) => (r === top ? { ...r, maxAmount: "" } : r));
};
