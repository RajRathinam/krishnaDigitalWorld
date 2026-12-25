import { Order, Cart, Product, User, Coupon, UserCoupon, sequelize, Sequelize, Gift, ShopInfo } from '../models/index.js';
import { GIFT_REVOKED, canScanOrderGift } from '../utils/orderGift.js';
import { sanitizeShippingAddress } from '../utils/shippingAddress.js';
import { generateOrderNumber } from '../utils/helpers.js';
import { wasStockDeducted, parseOrderItems } from '../utils/orderStock.js';
import { releaseOrderCoupon } from '../utils/orderCoupon.js';
import { reserveCoupon, CouponError } from '../utils/couponService.js';
import { deductStock, restoreStock as restoreItemsStock, StockError } from '../utils/stockService.js';
import {
  parseCartItems, filterValidCartItems, shippingCostFor, loadProductsById, buildOrderItems,
  computeFinalAmount, assignOrderGift, drawGiftForAmount, orderingDisabled
} from '../utils/orderBuilder.js';
import { getPagination } from '../utils/pagination.js';

/**
 * @desc    Create new order from cart
 * @route   POST /api/orders
 * @access  Private (Customer)
 */
export const createOrder = async (req, res) => {
  const transaction = await sequelize.transaction();

  try {
    const {
      shippingAddress,
      billingAddress,
      paymentMethod,
      notes,
      couponCode,
      deliveryType // new field
    } = req.body;

    // LOG-012: validate and clean the shipping address on the server (delivery area, lengths, phone)
    const cleanShipping = sanitizeShippingAddress(shippingAddress, { fallbackPhone: req.user.phone });
    if (!cleanShipping.ok) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        ...(cleanShipping.code ? { code: cleanShipping.code } : {}),
        message: cleanShipping.message
      });
    }
    const cleanBilling = billingAddress ? sanitizeShippingAddress(billingAddress, { fallbackPhone: req.user.phone, requireServiceable: false }) : null;

    // Check if delivery partners / order placement is enabled
    const shopInfo = await ShopInfo.findOne({ where: { isActive: true }, transaction });
    if (orderingDisabled(shopInfo)) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: 'Delivery partners are not available now. Please try again later.'
      });
    }

    // Get user's cart
    // LOG-013: the cart row is locked (FOR UPDATE) until this transaction ends. A second submission of the same cart (double tap,
    // retry after a timeout, second device) waits here, then reads the cart the first order already emptied and gets "Cart is empty"
    // instead of creating a duplicate order and deducting the stock twice.
    const cart = await Cart.findOne({
      where: { userId: req.user.id },
      order: [['id', 'ASC']], // LOG-026: the oldest cart if a customer has duplicates
      transaction,
      lock: transaction.LOCK.UPDATE
    });

    if (!cart || !cart.items || cart.items.length === 0) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: 'Cart is empty'
      });
    }

    // TECH-004: shared order-building rules (utils/orderBuilder.js)
    const shippingCost = shippingCostFor(deliveryType);
    const taxAmount = 0; // NO TAX

    const parsedItems = parseCartItems(cart.items);

    // Filter out invalid items (self-healing for corrupted carts)
    const validItems = filterValidCartItems(parsedItems);

    if (validItems.length !== parsedItems.length) {
      console.log(`🧹 cleaned ${parsedItems.length - validItems.length} corrupted items from cart`);
      cart.items = validItems;
      // Update cart in DB to make it permanent
      await Cart.update({ items: validItems }, { where: { id: cart.id }, transaction });

      if (validItems.length === 0) {
        await transaction.commit(); // Commit the cleanup
        return res.status(400).json({
          success: false,
          message: 'Cart contained invalid items and has been cleared. Please add products again.'
        });
      }
    }

    // PERF-007: one query for all products of the order; stock is locked and re-checked later in deductStock
    const built = buildOrderItems(validItems, await loadProductsById(validItems, transaction));
    if (!built.ok) {
      await transaction.rollback();
      return res.status(built.status).json({ success: false, message: built.message });
    }
    const { orderItems, totalPrice } = built;

    // SEC-008: shared coupon service — ownership/assignment, usage limit, single use, min amount, row lock
    let discountAmount = 0;
    let couponId = null;

    if (couponCode) {
      try {
        const reserved = await reserveCoupon(req.user.id, couponCode, totalPrice, transaction);
        discountAmount = reserved.discount;
        couponId = reserved.coupon.id;
      } catch (couponErr) {
        if (!(couponErr instanceof CouponError)) throw couponErr;
        await transaction.rollback();
        return res.status(couponErr.status).json({ success: false, message: couponErr.message });
      }
    }

    const finalAmount = computeFinalAmount({ totalPrice, shippingCost, taxAmount, discountAmount });

    // Cadre-based gift for online/COD orders (every order gets a gift of its cadre when online gifts are enabled)
    const { giftScanned, giftStatus, giftId } = await assignOrderGift({ finalAmount, shopInfo, transaction });

    // Generate order number
    const orderNumber = generateOrderNumber();

    // Create order
    const order = await Order.create({
      orderNumber,
      userId: req.user.id,
      orderItems,
      shippingAddress: cleanShipping.address,
      billingAddress: cleanBilling && cleanBilling.ok ? cleanBilling.address : cleanShipping.address,
      paymentMethod: paymentMethod || 'cod',
      paymentStatus: 'pending',
      orderStatus: 'pending',
      totalPrice,
      shippingCost,
      taxAmount,
      discountAmount,
      finalAmount,
      notes,
      couponId,
      giftScanned,
      giftStatus,
      giftId
    }, { transaction });

    // Deduct stock (LOG-002: product rows locked, all lines validated before writing, no clamping at 0)
    try {
      await deductStock(orderItems, transaction);
    } catch (stockErr) {
      if (!(stockErr instanceof StockError)) throw stockErr;
      await transaction.rollback();
      return res.status(400).json({ success: false, message: stockErr.message });
    }

    // Update coupon with order ID if used
    if (couponId) {
      await UserCoupon.update(
        { orderId: order.id, isUsed: true, usedAt: new Date() },
        {
          where: {
            userId: req.user.id,
            couponId,
            orderId: null
          },
          transaction
        }
      );
    }

    // Clear cart
    await cart.update({
      items: [],
      totalAmount: 0
    }, { transaction });

    await transaction.commit();

    const orderResponse = order.toJSON();

    res.status(201).json({
      success: true,
      message: 'Order created successfully',
      data: orderResponse
    });
  } catch (error) {
    await transaction.rollback();
    console.error('Create order error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while creating order',
      // SEC-015: internal details only in development
      error: process.env.NODE_ENV === 'development' ? error.message : undefined,
      stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
    });
  }
};

/**
 * @desc    Get user's orders
 * @route   GET /api/orders
 * @access  Private (Customer)
 */
export const getOrders = async (req, res) => {
  try {
    const { status } = req.query;
    const { page, limit, offset } = getPagination(req.query, { defaultLimit: 10 }); // PERF-001: capped page size

    const where = { userId: req.user.id };
    if (status) where.orderStatus = status;

    const { count, rows: orders } = await Order.findAndCountAll({
      where,
      limit: parseInt(limit),
      offset: parseInt(offset),
      order: [['created_at', 'DESC']], // Changed from 'createdAt' to 'created_at'
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['id', 'name', 'phone']
        }
      ]
    });

    // Parse orderItems if they are strings (robustness fix)
    const validOrders = orders.map(order => {
      const plainOrder = order.toJSON();
      try {
        if (typeof plainOrder.orderItems === 'string') {
          plainOrder.orderItems = JSON.parse(plainOrder.orderItems);
        }
      } catch (e) {
        console.error(`Error parsing orderItems for order ${order.id}:`, e);
        plainOrder.orderItems = [];
      }
      return plainOrder;
    });

    res.status(200).json({
      success: true,
      data: {
        orders: validOrders,
        pagination: {
          currentPage: parseInt(page),
          totalPages: Math.ceil(count / limit),
          totalItems: count,
          itemsPerPage: parseInt(limit)
        }
      }
    });
  } catch (error) {
    console.error('Get orders error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching orders'
    });
  }
};
/**
 * @desc    Get single order
 * @route   GET /api/orders/:id
 * @access  Private (Customer)
 */
export const getOrder = async (req, res) => {
  try {
    const { Op } = await import('sequelize');
    const order = await Order.findOne({
      where: {
        [Op.or]: [
          { id: req.params.id },
          { orderNumber: req.params.id }
        ],
        userId: req.user.id
      },
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['id', 'name', 'phone', 'email']
        },
        {
          model: Coupon,
          as: 'coupon',
          attributes: ['id', 'code', 'discountType', 'discountValue']
        },
        {
          model: Gift,
          as: 'gift',
          // LOG-016: the gifts table has no "price" column; requesting it made this endpoint fail for every order
          attributes: ['id', 'productName', 'image']
        }
      ]
    });

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      });
    }

    // Parse orderItems if it's a string
    let orderItems = order.orderItems;
    if (typeof orderItems === 'string') {
      try {
        orderItems = JSON.parse(orderItems);
      } catch (e) {
        console.error(`Error parsing orderItems for order ${order.id}:`, e);
        orderItems = [];
      }
    }
    if (!Array.isArray(orderItems)) orderItems = [];

    // Enrich order items with product details (one query for all items)
    const productIds = [...new Set(orderItems.map(item => item.productId).filter(Boolean))];
    const products = productIds.length
      ? await Product.findAll({
          where: { id: productIds },
          attributes: ['id', 'name', 'slug', 'images', 'colorsAndImages']
        })
      : [];
    const productById = new Map(products.map(p => [String(p.id), p]));

    const enrichedItems = orderItems.map((item) => ({
      ...item,
      product: productById.get(String(item.productId)) || null
    }));

    const enrichedOrder = {
      ...order.toJSON(),
      orderItems: enrichedItems
    };

    res.status(200).json({
      success: true,
      data: enrichedOrder
    });
  } catch (error) {
    console.error('Get order error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching order'
    });
  }
};
/**
 * @desc    Cancel order
 * @route   PUT /api/orders/:id/cancel
 * @access  Private (Customer)
 */
export const cancelOrder = async (req, res) => {
  const transaction = await sequelize.transaction();

  try {
    const order = await Order.findOne({
      where: {
        id: req.params.id,
        userId: req.user.id
      },
      transaction
    });

    if (!order) {
      await transaction.rollback();
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      });
    }

    // Check if order can be cancelled
    if (!['pending', 'processing'].includes(order.orderStatus)) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: `Order cannot be cancelled in "${order.orderStatus}" status`
      });
    }

    // LOG-001: decide BEFORE paymentStatus changes whether stock was really deducted
    // (unpaid online orders never deducted stock, so nothing must be added back)
    const restoreStock = wasStockDeducted(order);

    // LOG-005: a paid order is NOT marked "refunded" here, because no refund has happened yet.
    // It stays "paid" + cancelled (shown as "Refund pending") until the refund is actually processed.
    const refundPending = order.paymentStatus === 'paid';

    // Update order status
    await order.update({
      orderStatus: 'cancelled',
      paymentStatus: refundPending ? 'paid' : 'failed',
      ...GIFT_REVOKED // LOG-021: a cancelled order keeps no gift
    }, { transaction });
    if (refundPending) {
      console.warn(`[refund-required] order ${order.id} (${order.paymentMethod}) cancelled by customer after payment — refund pending`);
    }

    // Restore product stock per color (only if it was deducted) — LOG-002: shared, row-locked restore
    if (restoreStock) {
      await restoreItemsStock(parseOrderItems(order.orderItems), transaction);
    }

    // Refund coupon if used (LOG-006: shared, idempotent release; usedCount only decremented if released)
    await releaseOrderCoupon(order, transaction);

    await transaction.commit();

    res.status(200).json({
      success: true,
      message: refundPending
        ? 'Order cancelled successfully. Your refund will be processed to the original payment method.'
        : 'Order cancelled successfully',
      refundPending,
      data: order
    });
  } catch (error) {
    await transaction.rollback();
    console.error('Cancel order error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while cancelling order'
    });
  }
};

/**
 * @desc    Track order by tracking ID
 * @route   GET /api/orders/track/:trackingId
 * @access  Public
 */
export const trackOrder = async (req, res) => {
  try {
    const { trackingId } = req.params;

    // SEC-013: public endpoint - ids are validated, and only status and dates are returned (no name, phone or address)
    if (typeof trackingId !== 'string' || !/^[A-Za-z0-9_-]{6,64}$/.test(trackingId)) {
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      });
    }

    const order = await Order.findOne({
      where: { trackingId },
      attributes: ['orderNumber', 'orderStatus', 'estimatedDelivery', 'updatedAt']
    });

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      });
    }

    // Return limited info for public tracking
    const trackingInfo = {
      orderNumber: order.orderNumber,
      orderStatus: order.orderStatus,
      estimatedDelivery: order.estimatedDelivery,
      lastUpdated: order.updatedAt
    };

    res.status(200).json({
      success: true,
      data: trackingInfo
    });
  } catch (error) {
    console.error('Track order error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while tracking order'
    });
  }
};

/**
 * @desc    Get order by order number
 * @route   GET /api/orders/number/:orderNumber
 * @access  Private (Customer)
 */
export const getOrderByNumber = async (req, res) => {
  try {
    const { orderNumber } = req.params;

    const order = await Order.findOne({
      where: {
        orderNumber,
        userId: req.user.id
      },
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['id', 'name', 'phone', 'email']
        },
        {
          model: Coupon,
          as: 'coupon',
          attributes: ['id', 'code', 'discountType', 'discountValue']
        }
      ]
    });

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      });
    }

    res.status(200).json({
      success: true,
      data: order
    });
  } catch (error) {
    console.error('Get order by number error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching order'
    });
  }
};

/**
 * @desc    Scan order for a gift
 * @route   POST /api/orders/:id/scan-gift
 * @access  Private (Customer)
 */
export const scanOrderGift = async (req, res) => {
  try {
    const orderId = req.params.id; // Either order ID or orderNumber
    const order = await Order.findOne({
      where: {
        [Sequelize.Op.or]: [
          { id: isNaN(parseInt(orderId)) ? null : parseInt(orderId) },
          { orderNumber: orderId }
        ],
        userId: req.user.id
      }
    });

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    // LOG-021: no gift draw for cancelled orders or online orders that are not paid
    const scanCheck = canScanOrderGift(order);
    if (!scanCheck.ok) {
      return res.status(400).json({ success: false, code: scanCheck.code, message: scanCheck.message });
    }

    if (order.giftScanned) {
      return res.status(200).json({
        success: true,
        alreadyScanned: true,
        message: order.giftStatus === 'won' ? 'You already claimed your gift for this order!' : 'You already lost your gift. Better luck next time!'
      });
    }

    // 100% chance to win: a random active gift in the order's cadre
    const randomGift = await drawGiftForAmount(order.finalAmount);
    if (randomGift) {
      await order.update({
        giftScanned: true,
        giftStatus: 'won',
        giftId: randomGift.id
      });

      return res.status(200).json({
        success: true,
        alreadyScanned: false,
        status: 'won',
        gift: randomGift,
        message: 'Congratulations! You won a gift.'
      });
    }

    // If lost or no active gifts
    await order.update({
      giftScanned: true,
      giftStatus: 'lost'
    });

    return res.status(200).json({
      success: true,
      alreadyScanned: false,
      status: 'lost',
      message: 'Better luck next time!'
    });
    
  } catch (error) {
    console.error('Scan order gift error:', error);
    res.status(500).json({ success: false, message: 'Server error while scanning gift' });
  }
};

export const markGiftPopupSeen = async (req, res) => {
  try {
    const orderId = req.params.id;
    
    const order = await Order.findOne({
      where: {
        [Sequelize.Op.or]: [
          { id: isNaN(parseInt(orderId)) ? null : parseInt(orderId) },
          { orderNumber: orderId }
        ],
        userId: req.user.id
      }
    });

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }

    await order.update({ giftPopupSeen: true });
    
    res.status(200).json({ success: true, message: 'Gift popup marked as seen' });
  } catch (error) {
    console.error('Error marking gift popup as seen:', error);
    res.status(500).json({ success: false, message: 'Server error' });
  }
};