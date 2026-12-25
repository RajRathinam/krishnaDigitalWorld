import { startOfShopWeek, startOfShopMonth, startOfShopMonthOffset, shopMonthLabel } from '../utils/shopTime.js'; // LOG-020
import { revokeAllUserTokens } from '../utils/tokenRevocation.js'; // SEC-011
import { setAuditDetails } from '../utils/audit.js'; // TECH-005
import {
  User,
  Order,
  Product,
  Review,
  Coupon,
  Category,
  Brand,
  UserCoupon,
  sequelize
} from '../models/index.js';
import { Op } from 'sequelize';
import { format } from 'date-fns';
import { createObjectCsvStringifier } from 'csv-writer';
import { neutralizeRecord } from '../utils/csvSafe.js';
import { getAdminPagination } from '../utils/pagination.js';

/**
 * @desc    Get dashboard statistics
 * @route   GET /api/admin/stats
 * @access  Private (Admin)
 */
export const getDashboardStats = async (req, res) => {
  try {
    console.log('=== Getting Dashboard Basic Stats ===');

    let totalUsers = 0;
    let totalProducts = 0;
    let totalOrders = 0;

    try {
      totalUsers = await User.count({ where: { role: 'customer', isActive: true } });
      console.log('Total users count:', totalUsers);
    } catch (error) {
      console.error('Error counting users:', error.message);
    }

    try {
      totalProducts = await Product.count({ where: { isActive: true } });
      console.log('Total products count:', totalProducts);
    } catch (error) {
      console.error('Error counting products:', error.message);
    }

    try {
      totalOrders = await Order.count();
      console.log('Total orders count:', totalOrders);
    } catch (error) {
      console.error('Error counting orders:', error.message);
    }

    // Fetch orders: prioritise pending, then recent
    let recentOrders = [];
    try {
      const pendingOrders = await Order.findAll({
        where: { orderStatus: 'pending' },
        limit: 10,
        order: [['id', 'DESC']],
        include: [{ model: User, as: 'user', attributes: ['id', 'name', 'email'] }]
      });

      const latestOrders = await Order.findAll({
        limit: 5,
        order: [['id', 'DESC']],
        include: [{ model: User, as: 'user', attributes: ['id', 'name', 'email'] }]
      });

      const orderMap = new Map();
      pendingOrders.forEach(o => orderMap.set(o.id, o));
      latestOrders.forEach(o => orderMap.set(o.id, o));

      recentOrders = Array.from(orderMap.values())
        .sort((a, b) => b.id - a.id)
        .slice(0, 10);
    } catch (err) {
      console.error('Dashboard Recent Orders Error:', err.message);
    }

    // Popular products by sales quantity
    let popularProducts = [];
    try {
      // LOG-020: the ranking covers the LAST 30 DAYS of orders that were not cancelled (was: just the newest 200 orders of any kind);
      // only the items column is read, capped at 5000 orders. The quantities are still added up in JavaScript because the items are
      // stored as JSON inside the order (a SQL aggregate would need normalised order items - DB-004).
      const popularSince = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const ordersForStats = await Order.findAll({
        where: { orderStatus: { [Op.ne]: 'cancelled' }, created_at: { [Op.gte]: popularSince } },
        limit: 5000,
        attributes: ['orderItems'],
        order: [['id', 'DESC']]
      });

      const productSales = {};
      ordersForStats.forEach(order => {
        let items = order.orderItems;
        if (typeof items === 'string') {
          try { items = JSON.parse(items); } catch { items = []; }
        }
        if (Array.isArray(items)) {
          items.forEach(item => {
            const pId = item.productId || (item.product ? item.product.id : item.id);
            const qty = item.quantity || 0;
            if (pId && qty) {
              productSales[pId] = (productSales[pId] || 0) + parseInt(qty);
            }
          });
        }
      });

      const sortedIds = Object.keys(productSales)
        .sort((a, b) => productSales[b] - productSales[a])
        .slice(0, 5);

      if (sortedIds.length > 0) {
        popularProducts = await Product.findAll({
          where: { id: sortedIds },
          attributes: ['id', 'name', 'price', 'rating', 'totalReviews', 'colorsAndImages']
        });
        popularProducts.sort((a, b) => (productSales[b.id] || 0) - (productSales[a.id] || 0));
      } else {
        popularProducts = await Product.findAll({
          where: { isActive: true },
          limit: 5,
          order: [['rating', 'DESC'], ['totalReviews', 'DESC']],
          attributes: ['id', 'name', 'price', 'rating', 'totalReviews', 'colorsAndImages']
        });
      }
    } catch (err) {
      console.error('Dashboard Popular Products Error:', err.message);
    }

    // ─── Revenue — EXCLUDE cancelled orders ───────────────────────────────────
    // Previous code only filtered by paymentStatus: 'paid' which still included
    // cancelled orders that had been paid (e.g. COD marked paid then cancelled).
    // Fix: add orderStatus: { [Op.ne]: 'cancelled' } to every revenue query.
    // ─────────────────────────────────────────────────────────────────────────
    let totalRevenue       = 0;
    let monthlyRevenue     = 0;
    let weeklyRevenue      = 0;
    let cancelledRevenue   = 0;
    let cancelledOrders    = 0;
    let newUsersThisMonth  = 0;
    let newOrdersThisMonth = 0;

    try {
      // LOG-020: week / month start in the shop's time zone (Asia/Kolkata), not the server's
      const startOfMonth = startOfShopMonth();
      const startOfWeek  = startOfShopWeek();

      // ── Base filter shared by all three revenue queries ──
      // paymentStatus = 'paid'  AND  orderStatus != 'cancelled'
      const revenueWhere = {
        paymentStatus: 'paid',
        orderStatus:   { [Op.ne]: 'cancelled' },   // ← THE FIX
      };

      // All-time revenue (non-cancelled, paid)
      totalRevenue = parseFloat(
        await Order.sum('finalAmount', { where: revenueWhere }) || 0
      );

      // Monthly revenue (non-cancelled, paid, this month)
      monthlyRevenue = parseFloat(
        await Order.sum('finalAmount', {
          where: { ...revenueWhere, created_at: { [Op.gte]: startOfMonth } } // LOG-020: the Order model's time column is created_at ('createdAt' made this query fail and the error was swallowed, so the month/week figures were always 0)
        }) || 0
      );

      // Weekly revenue (non-cancelled, paid, this week)
      weeklyRevenue = parseFloat(
        await Order.sum('finalAmount', {
          where: { ...revenueWhere, created_at: { [Op.gte]: startOfWeek } }
        }) || 0
      );

      // Cancelled order stats — surfaced in the frontend callout banner
      cancelledOrders  = await Order.count({ where: { orderStatus: 'cancelled' } });
      cancelledRevenue = parseFloat(
        await Order.sum('finalAmount', { where: { orderStatus: 'cancelled' } }) || 0
      );

      newUsersThisMonth = await User.count({
        where: { role: 'customer', createdAt: { [Op.gte]: startOfMonth } }
      });

      newOrdersThisMonth = await Order.count({
        where: { created_at: { [Op.gte]: startOfMonth } }
      });

      console.log('Revenue (cancelled excluded):', { totalRevenue, monthlyRevenue, weeklyRevenue });
      console.log('Cancelled:', { cancelledOrders, cancelledRevenue });
    } catch (revenueError) {
      console.error('Error calculating revenue:', revenueError.message);
    }

    const responseData = {
      counts: {
        totalUsers,
        totalProducts,
        totalOrders,
        totalRevenue,
        monthlyRevenue,
        weeklyRevenue,
        // Extra fields for the frontend callout
        cancelledOrders,
        cancelledRevenue,
        newUsersThisMonth,
        newOrdersThisMonth,
      },
      recentOrders,
      popularProducts,
    };

    console.log('Sending response data:', responseData);

    return res.status(200).json({
      success: true,
      message: 'Dashboard statistics fetched successfully',
      data: responseData,
    });

  } catch (error) {
    console.error('=== Get dashboard stats CRITICAL ERROR ===');
    console.error('Error:', error.message);
    console.error('Error stack:', error.stack);

    return res.status(200).json({
      success: true,
      message: 'Using minimal dashboard data',
      data: {
        counts: {
          totalUsers: 0, totalProducts: 0, totalOrders: 0,
          totalRevenue: 0, monthlyRevenue: 0, weeklyRevenue: 0,
          cancelledOrders: 0, cancelledRevenue: 0,
          newUsersThisMonth: 0, newOrdersThisMonth: 0,
        },
        recentOrders: [],
        popularProducts: [],
      },
    });
  }
};

// ... rest of the adminController.js functions remain the same
// In adminController.js
export const testStats = async (req, res) => {
  try {
    res.status(200).json({
      success: true,
      message: 'API is working',
      data: {
        counts: {
          totalUsers: 1234,
          totalProducts: 567,
          totalOrders: 890,
          totalRevenue: 1234567,
          monthlyRevenue: 12345,
          yearlyRevenue: 123456,
          newUsersThisMonth: 45,
          newOrdersThisMonth: 67
        },
        recentOrders: [
          { id: "1", orderNumber: "ORD-001", totalPrice: 12500, orderStatus: "delivered", createdAt: new Date().toISOString() },
          { id: "2", orderNumber: "ORD-002", totalPrice: 8999, orderStatus: "shipped", createdAt: new Date().toISOString() }
        ],
        popularProducts: [
          { id: "1", name: "Test Product 1", price: 2999, rating: 4.5, totalReviews: 128 },
          { id: "2", name: "Test Product 2", price: 1999, rating: 4.2, totalReviews: 89 }
        ]
      }
    });
  } catch (error) {
    console.error('Admin controller error:', error);
    // SEC-015: no internal error text for clients
    res.status(500).json({
      success: false,
      message: 'Server error'
    });
  }
};
/**
 * @desc    Send birthday wishes manually
 * @route   POST /api/admin/send-birthday-wishes
 * @access  Private (Admin)
 */
export const sendBirthdayWishes = async (req, res) => {
  try {
    const result = await checkBirthdaysAndSendWishes();

    res.status(200).json({
      success: true,
      message: result.message,
      data: {
        count: result.count,
        users: result.users || []
      }
    });
  } catch (error) {
    console.error('Send birthday wishes error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while sending birthday wishes'
    });
  }
};

// ... rest of your adminController.js functions remain the same ...
// Make sure ALL functions import { Op } and use it properly

/**
 * @desc    Broadcast coupon to all users
 * @route   POST /api/admin/broadcast-coupon
 * @access  Private (Admin)
 */
export const broadcastCoupon = async (req, res) => {
  try {
    const { couponData } = req.body;

    if (!couponData || !couponData.code || !couponData.discountValue) {
      return res.status(400).json({
        success: false,
        message: 'Coupon data is required'
      });
    }

    // Create coupon
    const coupon = await Coupon.create({
      ...couponData,
      validFrom: couponData.validFrom || new Date(),
      validUntil: couponData.validUntil || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      isActive: true
    });

    // Get all active users
    const users = await User.findAll({
      where: {
        role: 'customer',
        isActive: true,
        isVerified: true
      },
      attributes: ['id']
    });

    // Assign coupon to users (in batches for performance)
    const batchSize = 100;
    const batches = Math.ceil(users.length / batchSize);

    const userCouponsArray = [];

    for (let i = 0; i < batches; i++) {
      const batch = users.slice(i * batchSize, (i + 1) * batchSize);
      const userCoupons = batch.map(user => ({
        userId: user.id,
        couponId: coupon.id,
        isUsed: false
      }));

      userCouponsArray.push(...userCoupons);
    }

    // Bulk create all user coupons
    if (userCouponsArray.length > 0) {
      await UserCoupon.bulkCreate(userCouponsArray, {
        ignoreDuplicates: true,
        validate: true
      });
    }

    res.status(201).json({
      success: true,
      message: `Coupon broadcasted to ${users.length} users`,
      data: {
        coupon,
        usersCount: users.length
      }
    });
  } catch (error) {
    console.error('Broadcast coupon error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while broadcasting coupon'
    });
  }
};


/**
 * @desc    Export user data as CSV
 * @route   GET /api/admin/users/export
 * @access  Private (Admin)
 */
export const exportUsers = async (req, res) => {
  try {
    const users = await User.findAll({
      attributes: [
        'id', 'customerCode', 'name', 'slug', 'phone', 'email',
        'role', 'dateOfBirth', 'isVerified', 'isActive',
        'giftReceived', 'profileImage', 'createdAt'
      ],
      order: [['createdAt', 'DESC']]
    });

    // Format data for CSV
    const csvData = users.map(user => ({
      id: user.id,
      customerCode: user.customerCode || '',
      name: user.name,
      slug: user.slug,
      phone: user.phone,
      email: user.email || '',
      role: user.role,
      dateOfBirth: user.dateOfBirth ? format(new Date(user.dateOfBirth), 'yyyy-MM-dd') : '',
      isVerified: user.isVerified ? 'Yes' : 'No',
      isActive: user.isActive ? 'Active' : 'Inactive',
      giftReceived: user.giftReceived ? 'Yes' : 'No',
      memberSince: format(new Date(user.createdAt), 'yyyy-MM-dd HH:mm:ss')
    }));

    // Create CSV stringifier
    const csvStringifier = createObjectCsvStringifier({
      header: [
        { id: 'id', title: 'ID' },
        { id: 'customerCode', title: 'Customer Code' },
        { id: 'name', title: 'Name' },
        { id: 'slug', title: 'Slug' },
        { id: 'phone', title: 'Phone' },
        { id: 'email', title: 'Email' },
        { id: 'role', title: 'Role' },
        { id: 'dateOfBirth', title: 'Date of Birth' },
        { id: 'isVerified', title: 'Verified' },
        { id: 'isActive', title: 'Status' },
        { id: 'giftReceived', title: 'Gift Received' },
        { id: 'memberSince', title: 'Member Since' }
      ]
    });

    const csvString = csvStringifier.getHeaderString() + csvStringifier.stringifyRecords(csvData.map(neutralizeRecord)); // SEC-024

    // Set headers for CSV download
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=users_${format(new Date(), 'yyyy-MM-dd')}.csv`);

    res.status(200).send(csvString);
  } catch (error) {
    console.error('Export users error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while exporting users'
    });
  }
};

/**
 * @desc    Search users with filters
 * @route   GET /api/admin/users/search
 * @access  Private (Admin)
 */
export const searchUsers = async (req, res) => {
  try {
    const {
      search = '',
      role,
      isVerified,
      isActive,
      dateFrom,
      dateTo,
      sortBy = 'createdAt',
      sortOrder = 'desc'
    } = req.query;

    const { page, limit, offset } = getAdminPagination(req.query, 20); // PERF-001: capped page size

    // Build where clause
    const where = {};

    if (role) where.role = role;
    if (isVerified !== undefined) where.isVerified = isVerified === 'true';
    if (isActive !== undefined) where.isActive = isActive === 'true';

    if (search) {
      where[Op.or] = [ // Use Op instead of Sequelize.Op
        { name: { [Op.like]: `%${search}%` } },
        { phone: { [Op.like]: `%${search}%` } },
        { email: { [Op.like]: `%${search}%` } },
        { slug: { [Op.like]: `%${search}%` } },
        { customerCode: { [Op.like]: `%${search}%` } }
      ];
    }

    if (dateFrom || dateTo) {
      where.createdAt = {};
      if (dateFrom) where.createdAt[Op.gte] = new Date(dateFrom); // Use Op
      if (dateTo) where.createdAt[Op.lte] = new Date(dateTo); // Use Op
    }

    // Validate sort field
    const allowedSortFields = ['id', 'name', 'phone', 'email', 'role', 'createdAt', 'updatedAt'];
    const validSortBy = allowedSortFields.includes(sortBy) ? sortBy : 'createdAt';
    const validSortOrder = ['asc', 'desc'].includes(sortOrder.toLowerCase()) ? sortOrder.toLowerCase() : 'desc';

    const { count, rows: users } = await User.findAndCountAll({
      where,
      limit: parseInt(limit),
      offset: parseInt(offset),
      order: [[validSortBy, validSortOrder]],
    });

    res.status(200).json({
      success: true,
      data: {
        users,
        pagination: {
          currentPage: parseInt(page),
          totalPages: Math.ceil(count / limit),
          totalItems: count,
          itemsPerPage: parseInt(limit)
        },
        filters: {
          search,
          role,
          isVerified,
          isActive,
          dateFrom,
          dateTo
        }
      }
    });
  } catch (error) {
    console.error('Search users error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while searching users'
    });
  }
};

/**
 * @desc    Get user details (admin view - all data)
 * @route   GET /api/admin/users/:id
 * @access  Private (Admin)
 */
export const getUserDetails = async (req, res) => {
  try {
    // Get basic user info first
    const user = await User.findByPk(req.params.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Get orders separately (simpler query)
    // Removed limit to ensure all orders are listed in customer details
    let orders = [];
    try {
      orders = await Order.findAll({
        where: { userId: user.id },
        order: [['created_at', 'DESC']]
      });
    } catch (orderError) {
      console.error('Error fetching orders:', orderError.message);
    }

    // Get reviews separately
    let reviews = [];
    try {
      reviews = await Review.findAll({
        where: { userId: user.id },
        limit: 50,
        order: [['created_at', 'DESC']]
      });
    } catch (reviewError) {
      console.error('Error fetching reviews:', reviewError.message);
    }

    // Calculate comprehensive stats
    const orderCount     = await Order.count({ where: { userId: user.id } });
    const cancelledCount = await Order.count({ where: { userId: user.id, orderStatus: 'cancelled' } });
    
    // Total cancelled amount
    const cancelledAmount = await Order.sum('finalAmount', {
      where: { 
        userId: user.id,
        orderStatus: 'cancelled'
      }
    }) || 0;

    // Exclude cancelled orders AND only include paid status
    const totalSpent = await Order.sum('finalAmount', {
      where: { 
        userId: user.id,
        orderStatus: { [Op.ne]: 'cancelled' },
        paymentStatus: 'paid'
      }
    }) || 0;

    const userData = user.toJSON();
    userData.orders = orders.map(order => {
      const orderData = order.toJSON ? order.toJSON() : order;
      let items = orderData.orderItems;
      try {
        if (typeof items === 'string') items = JSON.parse(items);
      } catch (e) { items = []; }

      return {
        id: orderData.id,
        orderNumber: orderData.orderNumber || orderData.order_number,
        totalPrice: parseFloat(orderData.finalAmount || orderData.totalPrice || orderData.total_price || 0),
        orderStatus: orderData.orderStatus || orderData.order_status,
        createdAt: orderData.createdAt || orderData.created_at,
        products: Array.isArray(items) ? items : []
      };
    });

    userData.reviews = reviews.map(review => ({
      id: review.id,
      rating: review.rating,
      comment: review.comment,
      createdAt: review.created_at
    }));

    userData.stats = {
      orderCount,
      cancelledCount,
      cancelledAmount: parseFloat(cancelledAmount),
      totalSpent: parseFloat(totalSpent),
      avgOrderValue: (orderCount - cancelledCount) > 0 ? parseFloat(totalSpent) / (orderCount - cancelledCount) : 0
    };

    res.status(200).json({
      success: true,
      data: userData
    });
  } catch (error) {
    console.error('Get user details error:', error);
    console.error('Full error details:', {
      name: error.name,
      message: error.message,
      sql: error.sql,
      stack: error.stack
    });

    res.status(500).json({
      success: false,
      message: 'Server error while fetching user details',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};
// ---- Staff role hierarchy (SEC-001) ----
const ROLE_RANK = { customer: 0, subadmin: 1, admin: 2 };
// Fields staff may edit through the generic user update endpoint.
// phone (login identity), customerCode, isVerified, OTP counters, etc. are intentionally excluded.
const ADMIN_EDITABLE_USER_FIELDS = ['name', 'email', 'dateOfBirth'];
// Roles that may be assigned through this endpoint. Admin accounts are never created here.
const ASSIGNABLE_ROLES = ['customer', 'subadmin'];
// True when actor's role is strictly higher than target's role
const outranks = (actor, target) =>
  (ROLE_RANK[actor?.role] ?? -1) > (ROLE_RANK[target?.role] ?? Number.MAX_SAFE_INTEGER);

/**
 * @desc    Update user (admin only)
 * @route   PUT /api/admin/users/:id
 * @access  Private (Admin)
 */
export const updateUser = async (req, res) => {
  try {
    const user = await User.findByPk(req.params.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    const isSelf = req.user.id === user.id;
    const body = req.body || {};

    // Staff may only manage accounts ranked below them (subadmin -> customers; admin -> customers & subadmins)
    if (!isSelf && !outranks(req.user, user)) {
      return res.status(403).json({
        success: false,
        message: 'You do not have permission to modify this account'
      });
    }

    // Only explicitly allowed fields can be changed (prevents mass assignment of phone, role, etc.)
    const notEditable = Object.keys(body).filter(k => !ADMIN_EDITABLE_USER_FIELDS.includes(k) && k !== 'role' && k !== 'isActive');
    if (notEditable.length > 0) {
      return res.status(400).json({
        success: false,
        message: `These fields cannot be changed here: ${notEditable.join(', ')}`
      });
    }

    const updates = {};
    for (const field of ADMIN_EDITABLE_USER_FIELDS) {
      if (body[field] !== undefined) updates[field] = body[field];
    }

    if (body.isActive !== undefined) {
      if (typeof body.isActive !== 'boolean') {
        return res.status(400).json({ success: false, message: 'isActive must be true or false' });
      }
      if (isSelf) {
        return res.status(400).json({ success: false, message: 'Cannot change your own account status' });
      }
      updates.isActive = body.isActive;
    }

    if (body.role !== undefined) {
      if (isSelf) {
        return res.status(400).json({ success: false, message: 'Cannot change your own role' });
      }
      if (req.user.role !== 'admin') {
        return res.status(403).json({ success: false, message: 'Only an admin can change user roles' });
      }
      if (!ASSIGNABLE_ROLES.includes(body.role)) {
        return res.status(400).json({
          success: false,
          message: `Role must be one of: ${ASSIGNABLE_ROLES.join(', ')}`
        });
      }
      updates.role = body.role;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ success: false, message: 'No valid fields to update' });
    }

    // TECH-005: exact old and new values of the changed fields go into the audit trail
    setAuditDetails(res, { entityId: user.id, before: Object.fromEntries(Object.keys(updates).map((k) => [k, user[k]])), after: updates });

    // Update only the whitelisted fields
    await user.update(updates, { fields: Object.keys(updates) });
    // SEC-011: a role change or deactivation ends every session of that user (their old tokens carried the old rights)
    if ('role' in updates || updates.isActive === false) await revokeAllUserTokens(user.id);
    console.info(`[admin-audit] user ${req.user.id} (${req.user.role}) updated user ${user.id}: ${Object.keys(updates).join(', ')}`);

    const updatedUser = await User.findByPk(req.params.id, {
    });

    res.status(200).json({
      success: true,
      message: 'User updated successfully',
      data: updatedUser
    });
  } catch (error) {
    console.error('Update user error:', error);

    if (error.name === 'SequelizeUniqueConstraintError') {
      const field = error.errors[0].path;
      return res.status(400).json({
        success: false,
        message: `${field} already exists`
      });
    }

    res.status(500).json({
      success: false,
      message: 'Server error while updating user'
    });
  }
};

/**
 * @desc    Toggle user active status
 * @route   PUT /api/admin/users/:id/status
 * @access  Private (Admin)
 */
export const toggleUserStatus = async (req, res) => {
  try {
    const user = await User.findByPk(req.params.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Don't allow deactivating own account
    if (req.user.id === user.id && user.isActive) {
      return res.status(400).json({
        success: false,
        message: 'Cannot deactivate your own account'
      });
    }

    // Staff may only change the status of accounts ranked below them
    if (req.user.id !== user.id && !outranks(req.user, user)) {
      return res.status(403).json({
        success: false,
        message: 'You do not have permission to change the status of this account'
      });
    }

    // Toggle status
    await user.update({ isActive: !user.isActive });
    console.info(`[admin-audit] user ${req.user.id} (${req.user.role}) set user ${user.id} isActive=${user.isActive}`);

    res.status(200).json({
      success: true,
      message: `User ${user.isActive ? 'activated' : 'deactivated'} successfully`,
      data: {
        id: user.id,
        isActive: user.isActive
      }
    });
  } catch (error) {
    console.error('Toggle user status error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while toggling user status'
    });
  }
};

/**
 * @desc    Delete user (soft delete)
 * @route   DELETE /api/admin/users/:id
 * @access  Private (Admin)
 */
export const deleteUser = async (req, res) => {
  try {
    const user = await User.findByPk(req.params.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Don't allow deleting own account
    if (req.user.id === user.id) {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete your own account'
      });
    }

    // Staff may only deactivate accounts ranked below them
    if (!outranks(req.user, user)) {
      return res.status(403).json({
        success: false,
        message: 'You do not have permission to delete this account'
      });
    }

    // Soft delete (deactivate)
    await user.update({ isActive: false });
    console.info(`[admin-audit] user ${req.user.id} (${req.user.role}) deactivated user ${user.id}`);

    // Optional: Archive user data
    // await user.destroy(); // For hard delete

    res.status(200).json({
      success: true,
      message: 'User deactivated successfully'
    });
  } catch (error) {
    console.error('Delete user error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while deleting user'
    });
  }
};

/**
 * @desc    Get user's orders (admin view)
 * @route   GET /api/admin/users/:id/orders
 * @access  Private (Admin)
 */
export const getUserOrdersAdmin = async (req, res) => {
  try {
    const { page, limit, offset } = getAdminPagination(req.query, 20); // PERF-001: capped page size

    const { count, rows: orders } = await Order.findAndCountAll({
      where: { userId: req.params.id },
      limit: parseInt(limit),
      offset: parseInt(offset),
      order: [['created_at', 'DESC']],
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['id', 'name', 'phone']
        }
      ]
    });

    res.status(200).json({
      success: true,
      data: {
        orders,
        pagination: {
          currentPage: parseInt(page),
          totalPages: Math.ceil(count / limit),
          totalItems: count,
          itemsPerPage: parseInt(limit)
        }
      }
    });
  } catch (error) {
    console.error('Get user orders admin error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching user orders'
    });
  }
};

/**
 * @desc    Get user's reviews (admin view)
 * @route   GET /api/admin/users/:id/reviews
 * @access  Private (Admin)
 */
export const getUserReviewsAdmin = async (req, res) => {
  try {
    const { page, limit, offset } = getAdminPagination(req.query, 20); // PERF-001: capped page size

    const { count, rows: reviews } = await Review.findAndCountAll({
      where: { userId: req.params.id },
      limit: parseInt(limit),
      offset: parseInt(offset),
      order: [['created_at', 'DESC']],
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['id', 'name', 'slug']
        },
        {
          model: Product,
          as: 'product',
          attributes: ['id', 'name', 'slug', 'images']
        }
      ]
    });

    res.status(200).json({
      success: true,
      data: {
        reviews,
        pagination: {
          currentPage: parseInt(page),
          totalPages: Math.ceil(count / limit),
          totalItems: count,
          itemsPerPage: parseInt(limit)
        }
      }
    });
  } catch (error) {
    console.error('Get user reviews admin error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching user reviews'
    });
  }
};

/**
 * @desc    Get user's cart (admin view)
 * @route   GET /api/admin/users/:id/cart
 * @access  Private (Admin)
 */
export const getUserCartAdmin = async (req, res) => {
  try {
    const cart = await Cart.findOne({
      where: { userId: req.params.id },
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['id', 'name', 'slug']
        }
      ]
    });

    if (!cart) {
      return res.status(404).json({
        success: false,
        message: 'Cart not found'
      });
    }

    res.status(200).json({
      success: true,
      data: cart
    });
  } catch (error) {
    console.error('Get user cart admin error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching user cart'
    });
  }
};

/**
 * @desc    Get customer analytics data
 * @route   GET /api/admin/users/analytics/customers
 * @access  Private (Admin)
 */
export const getCustomerAnalytics = async (req, res) => {
  try {
    const search = req.query.search || '';
    const status = req.query.status || 'all';
    const { page, limit, offset } = getAdminPagination(req.query, 15); // PERF-001: capped page size

    // Get base stats
    const totalCustomers = await User.count({ where: { role: 'customer', isActive: true } }).catch(() => 0);
    const orderedCustomersQuery = await sequelize.query(`
      SELECT COUNT(DISTINCT user_id) as count FROM orders 
      WHERE order_status != 'cancelled' AND user_id IN (SELECT id FROM users WHERE role = 'customer' AND is_active = true)
    `, { type: sequelize.QueryTypes.SELECT });
    const orderedCustomers = parseInt(orderedCustomersQuery[0]?.count || 0);
    const signupOnlyCustomers = Math.max(0, totalCustomers - orderedCustomers);

    // PERF-003: the order figures are computed ONCE per customer in a grouped derived table that is joined to users (before: two
    // correlated sub-queries per customer row, and the total was counted by loading every matching customer). The total is a COUNT(*).
    const searchText = String(search || '').trim().slice(0, 100);
    const likeText = `%${searchText.replace(/[\\%_]/g, (ch) => '\\' + ch)}%`;
    const where = ["u.role = 'customer'", 'u.is_active = 1'];
    const params = {};
    if (searchText) {
      where.push('(u.name LIKE :like OR u.email LIKE :like OR u.phone LIKE :like OR u.customer_code LIKE :like)');
      params.like = likeText;
    }
    if (status === 'ordered') where.push('COALESCE(agg.order_count, 0) > 0');
    else if (status === 'signup-only') where.push('COALESCE(agg.order_count, 0) = 0');

    const fromSql = `
      FROM users u
      LEFT JOIN (
        SELECT user_id,
               COUNT(*) AS order_count,
               SUM(CASE WHEN payment_status = 'paid' THEN final_amount ELSE 0 END) AS total_spent
          FROM orders
         WHERE order_status != 'cancelled'
         GROUP BY user_id
      ) agg ON agg.user_id = u.id
      WHERE ${where.join(' AND ')}`;

    const [rows, countRows] = await Promise.all([
      sequelize.query(
        `SELECT u.id, u.customer_code, u.name, u.email, u.phone, u.date_of_birth, u.is_verified, u.is_active, u.profile_image, u.created_at,
                COALESCE(agg.order_count, 0) AS orderCount, agg.total_spent AS totalSpent
         ${fromSql}
         ORDER BY u.created_at DESC, u.id DESC
         LIMIT :limit OFFSET :offset`,
        { replacements: { ...params, limit, offset }, type: sequelize.QueryTypes.SELECT }
      ),
      sequelize.query(`SELECT COUNT(*) AS n ${fromSql}`, { replacements: params, type: sequelize.QueryTypes.SELECT })
    ]);
    const customers = rows.map((r) => ({
      get: () => ({
        id: r.id, customerCode: r.customer_code, name: r.name, email: r.email, phone: r.phone, dateOfBirth: r.date_of_birth,
        isVerified: !!r.is_verified, isActive: !!r.is_active, profileImage: r.profile_image, createdAt: r.created_at,
        orderCount: Number(r.orderCount) || 0, totalSpent: r.totalSpent
      })
    }));
    const totalCount = Number(countRows[0]?.n) || 0;
    const totalPages = Math.ceil(totalCount / limit);

    const formattedCustomers = customers.map(customer => {
      const userData = customer.get({ plain: true });
      return {
        id: userData.id?.toString() || '',
        customerCode: userData.customerCode || `CUST-${userData.id}`,
        name: userData.name || 'Unknown',
        email: userData.email || 'No email',
        phone: userData.phone || 'No phone',
        dateOfBirth: userData.dateOfBirth ? new Date(userData.dateOfBirth).toISOString().split('T')[0] : 'Not set',
        orders: userData.orderCount || 0,
        totalSpent: parseFloat(userData.totalSpent || 0).toFixed(2),
        status: (userData.orderCount || 0) > 0 ? 'ordered' : 'signup-only',
        joinDate: (userData.createdAt || userData.created_at)
          ? new Date(userData.createdAt || userData.created_at).toISOString().split('T')[0]
          : new Date().toISOString().split('T')[0],
        isVerified: userData.isVerified || false,
        isActive: userData.isActive || true,
        profileImage: userData.profileImage || null
      };
    });

    res.status(200).json({
      success: true,
      message: 'Customer analytics fetched successfully',
      data: {
        totalCustomers,
        orderedCustomers,
        signupOnlyCustomers,
        customers: formattedCustomers,
        pagination: {
          total: totalCount,
          page,
          limit,
          totalPages
        }
      }
    });

  } catch (error) {
    console.error('Get customer analytics error:', error);
    console.error('Error details:', {
      name: error.name,
      message: error.message,
      sql: error.sql,
      parameters: error.parameters
    });

    res.status(500).json({
      success: false,
      message: 'Server error while fetching customer analytics',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// Also update the existing getUserAnalytics function if needed:
export const getUserAnalytics = async (req, res) => {
  try {
    // You can keep your existing analytics or redirect to the new function
    const startOfMonth = startOfShopMonth(); // LOG-020: shop time zone

    // Get user growth data: the last 12 months, each from the first instant of the month to the last millisecond (shop time zone;
    // the old range ended at the 00:00 of the month's last day, so that day's signups were never counted)
    const months = [];
    for (let i = 11; i >= 0; i--) {
      const startDate = startOfShopMonthOffset(-i);
      months.push({ label: shopMonthLabel(startDate), startDate, endDate: new Date(startOfShopMonthOffset(-i + 1).getTime() - 1) });
    }

    const userGrowth = await Promise.all(
      months.map(async ({ label, startDate, endDate }) => {

        const count = await User.count({
          where: {
            createdAt: {
              [Op.between]: [startDate, endDate]
            },
            role: 'customer'
          }
        }).catch(() => 0);

        return { month: label, count };
      })
    );

    // Get basic stats
    const totalCustomers = await User.count({
      where: { role: 'customer', isActive: true }
    }).catch(() => 0);

    const newCustomersThisMonth = await User.count({
      where: {
        createdAt: { [Op.gte]: startOfMonth },
        role: 'customer',
        isActive: true
      }
    }).catch(() => 0);

    // Get customers with orders
    const customersWithOrders = await User.count({
      where: {
        role: 'customer',
        isActive: true
      },
      include: [{
        model: Order,
        as: 'orders',
        required: true,
        where: {
          orderStatus: { [Op.ne]: 'cancelled' }
        }
      }]
    }).catch(() => 0);

    res.status(200).json({
      success: true,
      data: {
        userGrowth,
        totalCustomers,
        newCustomersThisMonth,
        customersWithOrders,
        customersWithoutOrders: totalCustomers - customersWithOrders
      }
    });
  } catch (error) {
    console.error('Get user analytics error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching user analytics'
    });
  }
};