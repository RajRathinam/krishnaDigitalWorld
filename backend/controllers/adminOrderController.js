import { Order, User, Product, Coupon, Gift, sequelize } from '../models/index.js';
import { GIFT_REVOKED } from '../utils/orderGift.js';
import { setAuditDetails } from '../utils/audit.js'; // TECH-005
import { Op, Sequelize } from 'sequelize'; // Add Sequelize import
import { generateTrackingId } from '../utils/trackingId.js';
import { ORDER_STATUS_FLOW, canTransitionOrderStatus } from '../utils/orderStatusFlow.js';
// import { sendOrderConfirmationEmail, sendOrderConfirmationSMS } from '../services/emailService.js';
import { sendOrderShippedSMS, sendOrderDeliveredSMS } from '../services/smsService.js';
import { notifyUser } from '../services/notificationService.js';
import { wasStockDeducted } from '../utils/orderStock.js';
import { restoreStock } from '../utils/stockService.js';
import { getAdminPagination } from '../utils/pagination.js';

/**
 * @desc    Get all orders (Admin)
 * @route   GET /api/admin/orders
 * @access  Private (Admin)
 */
export const getAllOrders = async (req, res) => {
  try {
    const {
      status,
      paymentMethod,
      search = '',
      dateFrom,
      dateTo,
      sortBy = 'createdAt',
      sortOrder = 'desc'
    } = req.query;

    const { page, limit, offset } = getAdminPagination(req.query, 20); // PERF-001: capped page size

    // Build where clause
    const where = {};

    if (status && status !== 'all') {
      where.orderStatus = status;
    }

    if (paymentMethod && paymentMethod !== 'all') {
      // 'online' means anything that is not 'cod'
      if (paymentMethod === 'online') {
        where.paymentMethod = { [Op.ne]: 'cod' };
      } else {
        where.paymentMethod = paymentMethod;
      }
    }

    if (search) {
      where[Op.or] = [
        { orderNumber: { [Op.like]: `%${search}%` } },
        { trackingId: { [Op.like]: `%${search}%` } },
        { '$user.name$': { [Op.like]: `%${search}%` } },
        { '$user.phone$': { [Op.like]: `%${search}%` } },
        { '$user.email$': { [Op.like]: `%${search}%` } }
      ];
    }

    if (dateFrom || dateTo) {
      where.created_at = {};
      if (dateFrom) {
        const dFrom = new Date(dateFrom);
        dFrom.setHours(0, 0, 0, 0);
        where.created_at[Op.gte] = dFrom;
      }
      if (dateTo) {
        const dTo = new Date(dateTo);
        dTo.setHours(23, 59, 59, 999);
        where.created_at[Op.lte] = dTo;
      }
    }

    // Validate sort field - IMPORTANT: Map camelCase to snake_case
    const sortFieldMap = {
      'createdAt': 'created_at',
      'updatedAt': 'updated_at',
      'orderNumber': 'order_number',
      'finalAmount': 'final_amount',
      'orderStatus': 'order_status'
    };

    const allowedSortFields = ['created_at', 'updated_at', 'order_number', 'final_amount', 'order_status'];
    const dbSortField = sortFieldMap[sortBy] || 'created_at';
    const validSortBy = allowedSortFields.includes(dbSortField) ? dbSortField : 'created_at';
    const validSortOrder = ['asc', 'desc'].includes(sortOrder.toLowerCase()) ? sortOrder.toLowerCase() : 'desc';

    console.log('Fetching orders with:', {
      where,
      limit: parseInt(limit),
      offset: parseInt(offset),
      sortField: validSortBy,
      sortOrder: validSortOrder
    });

    const { count, rows: orders } = await Order.findAndCountAll({
      where,
      limit: parseInt(limit),
      offset: parseInt(offset),
      order: [[validSortBy, validSortOrder]],
      subQuery: false, // Required when searching on joined models with limit
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['id', 'name', 'phone', 'email', 'slug']
        },
        {
          model: Gift,
          as: 'gift',
          attributes: ['id', 'productName', 'image']
        }
      ]
    });

    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfWeek = new Date(now);
    startOfWeek.setDate(now.getDate() - now.getDay());
    startOfWeek.setHours(0, 0, 0, 0);

    const revenueWhere = { ...where, paymentStatus: 'paid', orderStatus: { [Op.ne]: 'cancelled' } };
    const cancelledWhere = { ...where, orderStatus: 'cancelled' };

    const getMergedCreatedAt = (baseWhere, minDate) => {
      const merged = { ...baseWhere };
      if (merged.created_at) {
        merged.created_at = { ...merged.created_at };
        const currentGte = merged.created_at[Op.gte];
        merged.created_at[Op.gte] = (currentGte && currentGte > minDate) ? currentGte : minDate;
      } else {
        merged.created_at = { [Op.gte]: minDate };
      }
      return merged;
    };

    const includeUser = search ? [{ model: User, as: 'user', attributes: [] }] : [];

    const [
      totalRevenue,
      monthlyRev,
      weeklyRev,
      cancelledRev,
      cancelledMonthlyRev,
      cancelledWeeklyRev
    ] = await Promise.all([
      Order.sum('finalAmount', { where: revenueWhere, include: includeUser }),
      Order.sum('finalAmount', { where: getMergedCreatedAt(revenueWhere, startOfMonth), include: includeUser }),
      Order.sum('finalAmount', { where: getMergedCreatedAt(revenueWhere, startOfWeek), include: includeUser }),
      Order.sum('finalAmount', { where: cancelledWhere, include: includeUser }),
      Order.sum('finalAmount', { where: getMergedCreatedAt(cancelledWhere, startOfMonth), include: includeUser }),
      Order.sum('finalAmount', { where: getMergedCreatedAt(cancelledWhere, startOfWeek), include: includeUser })
    ]);

    // Compute per-status counts for the full filtered set
    const statusCountRows = await Order.findAll({
      where,
      attributes: [
        'orderStatus',
        [Sequelize.fn('COUNT', Sequelize.col('Order.id')), 'count']
      ],
      include: search ? [{ model: User, as: 'user', attributes: [] }] : [],
      group: ['Order.order_status'],
      raw: true
    });
    const statusCounts = { pending: 0, processing: 0, shipped: 0, delivered: 0, cancelled: 0 };
    statusCountRows.forEach(r => {
      const statusKey = r.orderStatus || r.order_status;
      if (statusCounts.hasOwnProperty(statusKey)) statusCounts[statusKey] = parseInt(r.count);
    });

    res.status(200).json({
      success: true,
      data: {
        orders: orders.map(order => {
          let items = order.orderItems;
          try {
            if (typeof items === 'string') items = JSON.parse(items);
          } catch (e) { items = []; }
          if (!Array.isArray(items)) items = [];

          return {
            id: order.id,
            orderNumber: order.orderNumber,
            userId: order.userId,
            customerName: order.user?.name || 'Unknown',
            customerPhone: order.user?.phone || '',
            customerEmail: order.user?.email || '',
            orderItems: items,
            shippingAddress: order.shippingAddress,
            orderStatus: order.orderStatus,
            paymentMethod: order.paymentMethod,
            paymentStatus: order.paymentStatus,
            merchantOrderId: order.merchantOrderId,
            phonePeTransactionId: order.phonePeTransactionId,
            totalPrice: order.totalPrice,
            shippingCost: order.shippingCost,
            finalAmount: order.finalAmount,
            trackingId: order.trackingId,
            taxAmount: order.taxAmount,
            isCouponProvided: order.isCouponProvided,
            giftStatus: order.giftStatus || order.dataValues?.gift_status || 'pending',
            giftScanned: order.giftScanned || order.dataValues?.gift_scanned || false,
            gift: order.gift || null,
            isCancelled: order.orderStatus === 'cancelled',
            isShipped: order.orderStatus === 'shipped' || order.orderStatus === 'delivered',
            createdAt: order.createdAt || order.dataValues?.created_at || order.created_at,
            updatedAt: order.updatedAt || order.dataValues?.updated_at || order.updatedAt
          };
        }),
        pagination: {
          total: count,
          page: parseInt(page),
          limit: parseInt(limit),
          totalPages: Math.ceil(count / limit)
        },
        statusCounts,
        totalRevenue: parseFloat(totalRevenue) || 0,
        monthlyRev: parseFloat(monthlyRev) || 0,
        weeklyRev: parseFloat(weeklyRev) || 0,
        cancelledRevenue: parseFloat(cancelledRev) || 0,
        cancelledMonthlyRev: parseFloat(cancelledMonthlyRev) || 0,
        cancelledWeeklyRev: parseFloat(cancelledWeeklyRev) || 0
      }
    });

  } catch (error) {
    console.error('Get all orders admin error:', error);
    console.error('SQL Error details:', {
      message: error.message,
      sql: error.sql,
      original: error.original?.message
    });

    res.status(500).json({
      success: false,
      message: 'Server error while fetching orders',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

/**
 * @desc    Get order details (admin)
 * @route   GET /api/admin/orders/:id
 * @access  Private (Admin)
 */
export const getOrderDetails = async (req, res) => {
  try {
    const order = await Order.findByPk(req.params.id, {
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['id', 'name', 'phone', 'email', 'slug'],
        },
        {
          model: Coupon,
          as: 'coupon',
          attributes: ['id', 'code', 'discountType', 'discountValue'],
        },
        {
          model: Gift,
          as: 'gift',
          attributes: ['id', 'productName', 'image'],
        },
      ],
    });

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found',
      });
    }

    /* ─────────────────────────────────────────────────────────────────
     * 1.  Parse orderItems
     * ───────────────────────────────────────────────────────────────── */
    let orderItems = order.orderItems;

    if (typeof orderItems === 'string') {
      try {
        orderItems = JSON.parse(orderItems);
      } catch (e) {
        console.error('Failed to parse orderItems:', e);
        orderItems = [];
      }
    }

    if (!Array.isArray(orderItems)) orderItems = [];

    /* ─────────────────────────────────────────────────────────────────
     * 2.  Enrich each item with live product data + resolved image
     * ───────────────────────────────────────────────────────────────── */
    const enrichedItems = await Promise.all(
      orderItems.map(async (item) => {
        try {
          if (typeof item !== 'object' || item === null) return {};

          const product = await Product.findByPk(item.productId, {
            attributes: ['id', 'name', 'slug', 'images', 'colorsAndImages', 'sku', 'price'],
          });

          /* -- images ------------------------------------------------- */
          let productImages = product?.images || [];
          if (typeof productImages === 'string') {
            try { productImages = JSON.parse(productImages); } catch { productImages = []; }
          }
          if (!Array.isArray(productImages)) productImages = [];

          /* -- colorsAndImages ---------------------------------------- */
          let colorsAndImages = product?.colorsAndImages || {};
          if (typeof colorsAndImages === 'string') {
            try { colorsAndImages = JSON.parse(colorsAndImages); } catch { colorsAndImages = {}; }
          }

          /* -- best image for this item (3-level priority) ------------ */
          let resolvedImage = item.image || null;

          if (!resolvedImage && item.colorName && colorsAndImages[item.colorName]) {
            const colorImgs = colorsAndImages[item.colorName];
            if (Array.isArray(colorImgs) && colorImgs.length > 0) {
              const mainImg = colorImgs.find((i) => i.type === 'main');
              resolvedImage = mainImg?.url || colorImgs[0]?.url || null;
            }
          }

          if (!resolvedImage && productImages.length > 0) {
            const first = productImages[0];
            resolvedImage = typeof first === 'string' ? first : first?.url || null;
          }

          /* -- numeric helpers ---------------------------------------- */
          const itemPrice    = parseFloat(item.price    || 0);
          const itemQuantity = parseInt(item.quantity   || 1, 10);
          const itemTotal    = parseFloat(item.totalPrice || item.total || itemPrice * itemQuantity || 0);

          return {
            id:          item.id          || null,
            productId:   item.productId   || null,
            name:        item.productName || item.name || product?.name || `Product #${item.productId}`,
            productName: item.productName || item.name || product?.name || null,
            quantity:    itemQuantity,
            price:       itemPrice,
            totalPrice:  itemTotal,
            total:       itemTotal,
            colorName:   item.colorName   || item.color || null,
            variant:     item.variant     || null,
            code:        item.code        || null,
            tax:         item.tax         || null,
            image:       resolvedImage,
            product: product
              ? {
                  id:             product.id,
                  name:           product.name,
                  slug:           product.slug,
                  sku:            product.sku,
                  price:          parseFloat(product.price || 0),
                  images:         productImages,
                  colorsAndImages,
                }
              : null,
          };
        } catch (err) {
          console.error(`Error enriching item (productId: ${item?.productId}):`, err);
          return {
            ...item,
            name:        item.productName || item.name || `Product #${item.productId}`,
            productName: item.productName || item.name || null,
            image:       item.image || null,
            product:     null,
          };
        }
      })
    );

    /* ─────────────────────────────────────────────────────────────────
     * 3.  Parse shipping / billing addresses
     * ───────────────────────────────────────────────────────────────── */
    let shippingAddress = order.shippingAddress;
    if (shippingAddress && typeof shippingAddress === 'string') {
      try { shippingAddress = JSON.parse(shippingAddress); }
      catch (e) { console.error('Failed to parse shippingAddress:', e); shippingAddress = {}; }
    }

    let billingAddress = order.billingAddress;
    if (billingAddress && typeof billingAddress === 'string') {
      try { billingAddress = JSON.parse(billingAddress); }
      catch (e) { console.error('Failed to parse billingAddress:', e); billingAddress = shippingAddress || {}; }
    }

    /* ─────────────────────────────────────────────────────────────────
     * 4.  Normalise every DECIMAL price field to Number.
     *     MySQL/Sequelize returns DECIMAL columns as strings — cast
     *     once here so the frontend never has to parseFloat anything.
     * ───────────────────────────────────────────────────────────────── */
    const totalPrice     = parseFloat(order.totalPrice     || 0);
    const shippingCost   = parseFloat(order.shippingCost   || 0);
    const taxAmount      = parseFloat(order.taxAmount      || 0);
    const discountAmount = parseFloat(order.discountAmount || 0);
    const finalAmount    = parseFloat(
      order.finalAmount ?? (totalPrice + shippingCost + taxAmount - discountAmount)
    );

    /* ─────────────────────────────────────────────────────────────────
     * 5.  Build the enriched response.
     *     Every field defined in the Order model is listed explicitly
     *     so nothing is silently dropped or renamed.
     * ───────────────────────────────────────────────────────────────── */
    const enrichedOrder = {

      /* ── Core identifiers ──────────────────────────────────────── */
      id:          order.id,
      orderNumber: order.orderNumber,
      userId:      order.userId,

      /* ── Order & payment status ────────────────────────────────── */
      orderStatus:      order.orderStatus,
      paymentStatus:    order.paymentStatus,
      paymentMethod:    order.paymentMethod,
      isCouponProvided: order.isCouponProvided,
      giftStatus:       order.giftStatus || order.dataValues?.gift_status || 'pending',
      giftScanned:      order.giftScanned || order.dataValues?.gift_scanned || false,
      gift:             order.gift || null,

      /* ── Items & addresses (enriched / parsed above) ───────────── */
      orderItems:     enrichedItems,
      shippingAddress,
      billingAddress,

      /* ── Full price breakdown (all Numbers) ────────────────────── */
      totalPrice,       // subtotal before shipping/tax/discount
      shippingCost,     // delivery charge  (0 = free shipping)
      taxAmount,        // GST / tax
      discountAmount,   // amount deducted by coupon
      finalAmount,      // what customer actually paid

      /* ── Tracking ──────────────────────────────────────────────── */
      trackingId: order.trackingId || null,
      notes:      order.notes      || null,

      /* ── Coupon FK + full coupon object ────────────────────────── */
      couponId: order.couponId || null,
      coupon:   order.coupon   || null,   // { id, code, discountType, discountValue }

      /* ── PhonePe / payment-gateway fields ──────────────────────── */
      merchantOrderId:      order.merchantOrderId      || null,
      phonePeTransactionId: order.phonePeTransactionId || null,
      phonePeResponse:      order.phonePeResponse      || null,

      /* ── Timestamps
       *    The model sets  createdAt: 'created_at', updatedAt: 'updated_at'
       *    so Sequelize exposes them as order.created_at / order.updated_at.
       *    We surface both aliases so the frontend works either way.
       * ─────────────────────────────────────────────────────────── */
      createdAt:  order.created_at || order.createdAt || null,
      updatedAt:  order.updated_at || order.updatedAt || null,
      created_at: order.created_at || order.createdAt || null,
      updated_at: order.updated_at || order.updatedAt || null,

      /* ── Associated user ───────────────────────────────────────── */
      user: order.user || null,   // { id, name, phone, email, slug }

      /* ── Derived convenience flags (saves re-calculation in UI) ── */
      hasCoupon:  discountAmount > 0 || !!order.coupon,
      isFreeShip: shippingCost === 0,
    };

    return res.status(200).json({
      success: true,
      data: enrichedOrder,
    });

  } catch (error) {
    console.error('Get order details error:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error while fetching order details',
    });
  }
};
/**
 * @desc    Update order status (admin)
 * @route   PUT /api/admin/orders/:id/status
 * @access  Private (Admin)
 */
export const updateOrderStatus = async (req, res) => {
  const transaction = await sequelize.transaction();

  try {
    const { status, deliveryPersonPhone } = req.body;
    const validStatuses = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'];

    if (!status || !validStatuses.includes(status)) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: `Valid status is required. Allowed: ${validStatuses.join(', ')}`
      });
    }

    if (status === 'shipped' && !deliveryPersonPhone) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: 'Delivery person WhatsApp number is required to mark an order as shipped'
      });
    }

    const order = await Order.findByPk(req.params.id, { transaction });

    if (!order) {
      await transaction.rollback();
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      });
    }

    const oldStatus = order.orderStatus;
    // LOG-001: evaluate before any update; unpaid online orders never deducted stock
    const stockWasDeducted = wasStockDeducted(order);

    // Prevent invalid status transitions
    if (oldStatus === 'cancelled' && status !== 'cancelled') {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: 'Cannot update status of a cancelled order'
      });
    }

    if (oldStatus === 'delivered') {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: 'Cannot update status of a delivered order'
      });
    }

    // LOG-007: online (non-COD) orders cannot be processed/shipped/delivered until the payment is confirmed.
    // Only "pending" (no change) and "cancelled" are allowed while payment is pending/failed.
    const FULFILMENT_STATUSES = ['processing', 'shipped', 'delivered'];
    if (order.paymentMethod !== 'cod' && order.paymentStatus !== 'paid' && FULFILMENT_STATUSES.includes(status)) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        code: 'PAYMENT_NOT_COMPLETED',
        message: `Payment for this ${String(order.paymentMethod || 'online').toUpperCase()} order is "${order.paymentStatus}". ` +
          'It can be processed only after the payment is confirmed. You can cancel it instead.'
      });
    }

    // LOG-008: only forward transitions (pending > processing > shipped > delivered); cancel only before shipping
    if (oldStatus === status && status !== 'shipped') {
      // same status again: nothing to change, no notification, no stock movement
      await transaction.rollback();
      return res.status(200).json({
        success: true,
        message: `Order is already "${status}"`,
        data: order
      });
    }

    if (!canTransitionOrderStatus(oldStatus, status)) {
      await transaction.rollback();
      const next = ORDER_STATUS_FLOW[oldStatus] || [];
      return res.status(400).json({
        success: false,
        code: 'INVALID_STATUS_TRANSITION',
        message: `Cannot change an order from "${oldStatus}" to "${status}".` +
            (next.length ? ` Allowed next status: ${next.filter((s) => s !== oldStatus).join(', ')}.` : '') +
            (oldStatus === 'shipped' && status === 'cancelled' ? ' A shipped order cannot be cancelled here (it is in transit).' : '')
      });
    }

    // Update order
    const updateData = { orderStatus: status };
    if (status === 'cancelled') Object.assign(updateData, GIFT_REVOKED); // LOG-021: a cancelled order keeps no gift

    // Generate tracking ID when shipping
    if (status === 'shipped' && !order.trackingId) {
      updateData.trackingId = generateTrackingId(); // SEC-013
    }

    if (status === 'shipped' && deliveryPersonPhone) {
      updateData.deliveryPersonPhone = deliveryPersonPhone;
    }

    // Update payment status for COD orders when delivered
    if (status === 'delivered' && order.paymentMethod === 'cod' && order.paymentStatus === 'pending') {
      updateData.paymentStatus = 'paid';
    }

    await order.update(updateData, { transaction });

    // Restore product stock if order is being cancelled (only if stock was actually deducted)
    if (status === 'cancelled' && oldStatus !== 'cancelled' && stockWasDeducted) {
      // LOG-002: shared, row-locked restore
      await restoreStock(order.orderItems, transaction);
    }

    await transaction.commit();
    setAuditDetails(res, { entityId: order.id, before: { orderStatus: oldStatus }, after: { orderStatus: status }, details: { orderNumber: order.orderNumber } }); // TECH-005
    console.log(`[order-status] order=${order.id} ${oldStatus} -> ${status} by user=${req.user?.id} (${req.user?.role})`); // LOG-008: audit line

    // Send notifications based on status change
    const user = await User.findByPk(order.userId);

    if (status === 'shipped' && user) {
      await sendOrderShippedSMS(user.phone, order.orderNumber, order.trackingId);
      const deliveryContactLine = order.deliveryPersonPhone
        ? ` Delivery person contact: ${order.deliveryPersonPhone}.`
        : '';
      await notifyUser({
        userId: user.id,
        type: 'order_shipped',
        title: 'Order Shipped! 🚚',
        body: `Your order #${order.orderNumber} has been shipped. Track it with ID: ${order.trackingId}.${deliveryContactLine}`,
        data: { orderId: order.id, deliveryPersonPhone: order.deliveryPersonPhone || null },
        pushToken: user.fcmToken
      });
    } else if (status === 'delivered' && user) {
      await sendOrderDeliveredSMS(user.phone, order.orderNumber);
      await notifyUser({
        userId: user.id,
        type: 'order_delivered',
        title: 'Order Delivered! 🎉',
        body: `Your order #${order.orderNumber} has been delivered. Thank you for shopping with us!`,
        data: { orderId: order.id },
        pushToken: user.fcmToken
      });
    } else if (user) {
       // Send general status update for other statuses (optional, but good for processing, etc)
       const statusFormatted = status.charAt(0).toUpperCase() + status.slice(1);
       await notifyUser({
          userId: user.id,
          type: 'order_status',
          title: `Order ${statusFormatted}`,
          body: `The status of your order #${order.orderNumber} is now ${statusFormatted}.`,
          data: { orderId: order.id },
          pushToken: user.fcmToken
       });
    }

    res.status(200).json({
      success: true,
      message: `Order status updated from "${oldStatus}" to "${status}"`,
      data: order
    });
  } catch (error) {
    await transaction.rollback();
    console.error('Update order status error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while updating order status'
    });
  }
};

/**
 * @desc    Update payment status (admin)
 * @route   PUT /api/admin/orders/:id/payment
 * @access  Private (Admin)
 */
export const updatePaymentStatus = async (req, res) => {
  try {
    const { status } = req.body;
    const validStatuses = ['pending', 'paid', 'failed', 'refunded'];

    if (!status || !validStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Valid status is required. Allowed: ${validStatuses.join(', ')}`
      });
    }

    const order = await Order.findByPk(req.params.id);

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      });
    }

    // Only allow payment status updates for COD orders
    if (order.paymentMethod !== 'cod') {
      return res.status(403).json({
        success: false,
        message: 'Payment status can only be manually updated for COD orders. Online payments are auto-managed by the payment gateway.'
      });
    }

    const oldStatus = order.paymentStatus;
    await order.update({ paymentStatus: status });

    res.status(200).json({
      success: true,
      message: `Payment status updated from "${oldStatus}" to "${status}"`,
      data: order
    });
  } catch (error) {
    console.error('Update payment status error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while updating payment status'
    });
  }
};

/**
 * @desc    Get order statistics (admin)
 * @route   GET /api/admin/orders/stats
 * @access  Private (Admin)
 */
export const getOrderStats = async (req, res) => {
  try {
    const today = new Date();
    const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    const startOfYear = new Date(today.getFullYear(), 0, 1);

    // Get counts by status
    const statusCounts = await Order.findAll({
      attributes: [
        'orderStatus',
        [Sequelize.fn('COUNT', Sequelize.col('id')), 'count']
      ],
      group: ['orderStatus']
    });

    // Get payment status counts
    const paymentStatusCounts = await Order.findAll({
      attributes: [
        'paymentStatus',
        [Sequelize.fn('COUNT', Sequelize.col('id')), 'count']
      ],
      group: ['paymentStatus']
    });

    // Get revenue stats
    const totalRevenue = await Order.sum('finalAmount');
    const monthlyRevenue = await Order.sum('finalAmount', {
      where: {
        createdAt: { [Sequelize.Op.gte]: startOfMonth }
      }
    });
    const yearlyRevenue = await Order.sum('finalAmount', {
      where: {
        createdAt: { [Sequelize.Op.gte]: startOfYear }
      }
    });

    // Get recent 30 days revenue trend
    const revenueTrend = [];
    for (let i = 29; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      const startOfDay = new Date(date.setHours(0, 0, 0, 0));
      const endOfDay = new Date(date.setHours(23, 59, 59, 999));

      const revenue = await Order.sum('finalAmount', {
        where: {
          createdAt: {
            [Sequelize.Op.between]: [startOfDay, endOfDay]
          }
        }
      });

      revenueTrend.push({
        date: date.toISOString().split('T')[0],
        revenue: revenue || 0
      });
    }

    res.status(200).json({
      success: true,
      data: {
        statusCounts,
        paymentStatusCounts,
        revenue: {
          total: totalRevenue || 0,
          monthly: monthlyRevenue || 0,
          yearly: yearlyRevenue || 0
        },
        revenueTrend,
        totalOrders: await Order.count()
      }
    });
  } catch (error) {
    console.error('Get order stats error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching order statistics'
    });
  }
};

/**
 * @desc    Search orders (admin)
 * @route   GET /api/admin/orders/search
 * @access  Private (Admin)
 */
export const searchOrders = async (req, res) => {
  try {
    const {
      query,
      status,
      paymentStatus,
      dateFrom,
      dateTo
    } = req.query;

    const { page, limit, offset } = getAdminPagination(req.query, 20); // PERF-001: capped page size

    // Build where clause
    const where = {};

    if (status) where.orderStatus = status;
    if (paymentStatus) where.paymentStatus = paymentStatus;

    if (dateFrom || dateTo) {
      where.createdAt = {};
      if (dateFrom) where.createdAt[Sequelize.Op.gte] = new Date(dateFrom);
      if (dateTo) where.createdAt[Sequelize.Op.lte] = new Date(dateTo);
    }

    if (query) {
      where[Sequelize.Op.or] = [
        { orderNumber: { [Sequelize.Op.like]: `%${query}%` } },
        { trackingId: { [Sequelize.Op.like]: `%${query}%` } },
        { '$user.name$': { [Sequelize.Op.like]: `%${query}%` } },
        { '$user.phone$': { [Sequelize.Op.like]: `%${query}%` } },
        { '$user.email$': { [Sequelize.Op.like]: `%${query}%` } }
      ];
    }

    const { count, rows: orders } = await Order.findAndCountAll({
      where,
      limit: parseInt(limit),
      offset: parseInt(offset),
      order: [['created_at', 'DESC']],
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['id', 'name', 'phone', 'email'],
          required: query ? true : false
        }
      ]
    });

    res.status(200).json({
      success: true,
      data: {
        orders: orders.map(order => {
          let items = order.orderItems;
          try {
            if (typeof items === 'string') {
              items = JSON.parse(items);
            }
          } catch (e) {
            items = [];
          }
          if (!Array.isArray(items)) items = [];
          return {
            ...order.toJSON(),
            orderItems: items
          };
        }),
        pagination: {
          currentPage: parseInt(page),
          totalPages: Math.ceil(count / limit),
          totalItems: count,
          itemsPerPage: parseInt(limit)
        }
      }
    });
  } catch (error) {
    console.error('Search orders error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while searching orders'
    });
  }
};