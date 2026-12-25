// SEC-024: one CSV cell writer for every admin export.
// A cell that starts with = + - @ (or a tab / carriage return) is read as a FORMULA by Excel and Google Sheets, so a customer who
// registers as  =HYPERLINK("http://evil",...)  could run something when the admin opens the export. Such text gets a leading
// apostrophe, which spreadsheets show as plain text. Plain numbers (including -5 and +919876543210) are left alone.
const PURE_NUMBER = /^[-+]?\d+(\.\d+)?$/;
const FORMULA_START = /^[=+\-@\t\r]/;

export const neutralizeFormula = (value) => {
    const s = String(value ?? "");
    return FORMULA_START.test(s) && !PURE_NUMBER.test(s) ? `'${s}` : s;
};

export const csvCell = (value) => {
    const s = neutralizeFormula(value);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
