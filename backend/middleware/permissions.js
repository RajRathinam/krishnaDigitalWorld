/**
 * SEC-017: permissions instead of "admin or subadmin may do everything".
 *
 * admin     : every permission.
 * subadmin  : only the permissions below (the day-to-day shop work). Everything that changes people, money settings or deletes data
 *             for good is admin-only: managing users and their roles, exporting customers, shop settings, refunds, deleting coupons,
 *             hard deletes (?hardDelete=true) of products / brands / categories / advertisements.
 * customer  : none.
 *
 * Change the subadmin set without a code change with SUBADMIN_PERMISSIONS="products.manage,orders.manage,..." in .env.
 */
export const ALL_PERMISSIONS = [
  'dashboard.view',     // dashboard statistics
  'products.manage',    // create / edit products, stock, soft delete
  'orders.manage',      // order list, details, status, COD payment status
  'catalog.manage',     // brands, categories, hero slider, advertisements
  'coupons.manage',     // create / edit / assign coupons, broadcast
  'gifts.manage',       // gifts, offline claims, bill QR
  'reviews.moderate',   // approve / hide reviews
  'birthdays.manage',   // birthday list, wishes, offers
  'customers.view',     // read-only customer lookup (search, details, orders, reviews, cart)
  'users.manage',       // change / deactivate / delete users, customer exports and analytics   (admin only by default)
  'settings.manage',    // shop info, online gifts, add-to-cart switch                          (admin only by default)
  'notifications.send', // custom push notifications to customers (admin panel)                  (admin only by default)
];

export const DEFAULT_SUBADMIN_PERMISSIONS = [
  'dashboard.view', 'products.manage', 'orders.manage', 'catalog.manage', 'coupons.manage',
  'gifts.manage', 'reviews.moderate', 'birthdays.manage', 'customers.view',
];

export const getSubadminPermissions = () => {
  const raw = process.env.SUBADMIN_PERMISSIONS;
  if (raw === undefined || String(raw).trim() === '') return DEFAULT_SUBADMIN_PERMISSIONS;
  return String(raw).split(',').map((s) => s.trim()).filter((s) => ALL_PERMISSIONS.includes(s));
};

export const hasPermission = (user, permission) => {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'subadmin') return getSubadminPermissions().includes(permission);
  return false;
};

/** Route guard. Use after authenticate. */
export const requirePermission = (permission) => {
  if (!ALL_PERMISSIONS.includes(permission)) throw new Error(`Unknown permission "${permission}"`);
  const guard = (req, res, next) => {
    if (hasPermission(req.user, permission)) return next();
    return res.status(403).json({
      success: false,
      code: 'PERMISSION_DENIED',
      message: req.user && req.user.role === 'subadmin'
        ? 'Your account does not have permission for this action. Please ask an admin.'
        : 'Access denied.'
    });
  };
  guard.requiredPermission = permission; // lets tests / tooling list which permission a route needs
  return guard;
};

/** For actions inside a controller (for example a hard delete). Sends the 403 itself and returns false when not allowed. */
export const adminOnlyAction = (req, res, what = 'This action') => {
  if (req.user && req.user.role === 'admin') return true;
  res.status(403).json({ success: false, code: 'PERMISSION_DENIED', message: `${what} is only available to an admin.` });
  return false;
};
