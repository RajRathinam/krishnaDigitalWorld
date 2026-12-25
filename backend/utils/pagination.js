/**
 * PERF-001: shared page / limit parsing with a server-side cap.
 *
 * - Public and customer endpoints: max API_MAX_PAGE_SIZE rows per request (default 100).
 * - Admin / subadmin endpoints: max ADMIN_MAX_PAGE_SIZE rows per request (default 2000). The admin panel's
 *   "All" view and CSV exports page through results in chunks of this size.
 * A larger ?limit= is silently reduced to the cap (clients get the real value back in itemsPerPage).
 */

const envInt = (name, fallback) => {
  const v = parseInt(process.env[name], 10);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

export const publicMaxPageSize = () => envInt('API_MAX_PAGE_SIZE', 100);
export const adminMaxPageSize = () => envInt('ADMIN_MAX_PAGE_SIZE', 2000);

const MAX_PAGE = 100000;

export const isStaff = (user) => !!user && (user.role === 'admin' || user.role === 'subadmin');

/**
 * @param {object} query      req.query
 * @param {object} [options]
 * @param {number} [options.defaultLimit=20]
 * @param {number} [options.maxLimit]  defaults to the public cap
 * @returns {{ page: number, limit: number, offset: number }}
 */
export const getPagination = (query = {}, { defaultLimit = 20, maxLimit } = {}) => {
  const max = maxLimit ?? publicMaxPageSize();
  let page = parseInt(query.page, 10);
  if (!Number.isFinite(page) || page < 1) page = 1;
  page = Math.min(page, MAX_PAGE);

  let limit = parseInt(query.limit, 10);
  if (!Number.isFinite(limit) || limit < 1) limit = defaultLimit;
  limit = Math.min(limit, max);

  return { page, limit, offset: (page - 1) * limit };
};

/** Admin-only endpoints. */
export const getAdminPagination = (query, defaultLimit = 20) =>
  getPagination(query, { defaultLimit, maxLimit: adminMaxPageSize() });

/** Endpoints shared by the storefront and the admin panel: the cap depends on who is asking. */
export const getPaginationFor = (req, defaultLimit = 20) =>
  getPagination(req.query, { defaultLimit, maxLimit: isStaff(req.user) ? adminMaxPageSize() : publicMaxPageSize() });
