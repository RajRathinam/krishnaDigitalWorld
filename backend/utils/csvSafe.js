// SEC-024: same rule as admin/src/lib/csv.js - text that starts with = + - @ (or tab / carriage return) would be run as a formula
// when the CSV is opened in Excel / Google Sheets, so it gets a leading apostrophe. Plain numbers are left alone.
const PURE_NUMBER = /^[-+]?\d+(\.\d+)?$/;
const FORMULA_START = /^[=+\-@\t\r]/;

export const neutralizeFormula = (value) => {
  if (typeof value !== 'string') return value;
  return FORMULA_START.test(value) && !PURE_NUMBER.test(value) ? `'${value}` : value;
};

export const neutralizeRecord = (record) =>
  Object.fromEntries(Object.entries(record).map(([k, v]) => [k, neutralizeFormula(v)]));
