import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';
import { generateTrackingId } from '../utils/trackingId.js';

const Order = sequelize.define('Order', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  orderNumber: {
    type: DataTypes.STRING(50),
    unique: true,
    allowNull: false
  },
  userId: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: 'users',
      key: 'id'
    }
  },
  orderItems: {
    type: DataTypes.JSON,
    allowNull: false,
    defaultValue: []
  },
  shippingAddress: {
    type: DataTypes.JSON,
    allowNull: false
  },
  billingAddress: {
    type: DataTypes.JSON,
    allowNull: true
  },
  paymentMethod: {
    type: DataTypes.ENUM('cod', 'card', 'upi'),
    defaultValue: 'cod'
  },
  // REMOVED emiTenure
  paymentStatus: {
    type: DataTypes.ENUM('pending', 'paid', 'failed', 'refunded'),
    defaultValue: 'pending'
  },
  isCouponProvided: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    field: 'is_coupon_provided',
    comment: 'Track if admin has provided a coupon for this order (only one coupon per order)'
  },
  orderStatus: {
    type: DataTypes.ENUM('pending', 'processing', 'shipped', 'delivered', 'cancelled'),
    defaultValue: 'pending'
  },
  totalPrice: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: false
  },
  shippingCost: {
    type: DataTypes.DECIMAL(10, 2),
    defaultValue: 0
  },
  taxAmount: {
    type: DataTypes.DECIMAL(10, 2),
    defaultValue: 0
  },
  discountAmount: {
    type: DataTypes.DECIMAL(10, 2),
    defaultValue: 0
  },
  finalAmount: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: false
  },
  trackingId: {
    type: DataTypes.STRING(100),
    unique: true,
    allowNull: true
  },
  deliveryPersonPhone: {
    type: DataTypes.STRING(20),
    allowNull: true,
    field: 'delivery_person_phone'
  },
  notes: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  couponId: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: 'coupons',
      key: 'id'
    }
  },
  giftScanned: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    field: 'gift_scanned'
  },
  giftStatus: {
    type: DataTypes.ENUM('pending', 'won', 'lost'),
    defaultValue: 'pending',
    field: 'gift_status'
  },
  giftId: {
    type: DataTypes.INTEGER,
    allowNull: true,
    field: 'gift_id',
    references: {
      model: 'gifts',
      key: 'id'
    }
  },
  giftPopupSeen: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    field: 'gift_popup_seen'
  },
  // ── PhonePe PG v2 fields ────────────────────
  merchantOrderId: {
    type: DataTypes.STRING(120),
    unique: true,
    allowNull: true,
    field: 'merchantOrderId'
  },
  phonePeTransactionId: {
    type: DataTypes.STRING(120),
    allowNull: true,
    field: 'phonePeTransactionId'
  },
  phonePeResponse: {
    type: DataTypes.JSON,
    allowNull: true,
    field: 'phonePeResponse'
  }
}, {
  tableName: 'orders',
  timestamps: true, // This enables createdAt and updatedAt
  createdAt: 'created_at', // Maps to database column
  updatedAt: 'updated_at',
  // PERF-008: indexes for the frequent filters and sorts (the same ones scripts/db008_add_indexes.js adds to an existing database)
  indexes: [
    { name: 'idx_orders_status_created', fields: ['order_status', 'created_at'] },
    { name: 'idx_orders_user_created', fields: ['user_id', 'created_at'] },
    { name: 'idx_orders_payment_created', fields: ['payment_status', 'created_at'] },
    { name: 'idx_orders_created', fields: ['created_at'] }
  ],
  hooks: {
    beforeValidate: (order) => {
      // Generate order number if not provided
      if (!order.orderNumber) {
        const timestamp = Date.now();
        const random = Math.floor(Math.random() * 1000);
        order.orderNumber = `ORD${timestamp}${random}`;
      }

      // Generate tracking ID if not provided and order is shipped
      if (!order.trackingId && order.orderStatus === 'shipped') {
        order.trackingId = generateTrackingId(); // SEC-013: random, not timestamp-based
      }

      // Calculate final amount
      // LOG-010: MySQL DECIMAL values come back as strings, so everything is converted with Number() first (string "+" would
      // concatenate and give NaN), the result is never negative (a coupon larger than the order) and is rounded to 2 decimals.
      if (order.totalPrice !== undefined) {
        const total = Number(order.totalPrice);
        const shipping = Number(order.shippingCost || 0);
        const tax = Number(order.taxAmount || 0);
        const discount = Number(order.discountAmount || 0);
        const computed = total + shipping + tax - discount;
        if (Number.isFinite(computed)) {
          order.finalAmount = Math.round(Math.max(0, computed) * 100) / 100;
        }
      }
    }
  }
});

export default Order;