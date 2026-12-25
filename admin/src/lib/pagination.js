// PERF-001: the API returns at most ADMIN_PAGE_SIZE rows per request (server: ADMIN_MAX_PAGE_SIZE, default 2000).
// "All" in list views asks for one page of this size; CSV exports page through everything.
export const ADMIN_PAGE_SIZE = 2000;

/**
 * Fetch every row by requesting pages of ADMIN_PAGE_SIZE until a short page comes back.
 * @param {(page: number, limit: number) => Promise<any[]>} fetchPage  returns the rows of one page
 * @param {number} [maxPages=50]  safety stop (100,000 rows)
 */
export async function fetchAllPages(fetchPage, maxPages = 50) {
    const all = [];
    for (let page = 1; page <= maxPages; page++) {
        const rows = (await fetchPage(page, ADMIN_PAGE_SIZE)) || [];
        all.push(...rows);
        if (rows.length < ADMIN_PAGE_SIZE) break;
    }
    return all;
}
