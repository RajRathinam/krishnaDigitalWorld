import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';
import { generateUniqueSlug } from '../utils/slugGenerator.js';

// DB-001: models whose rows reference users.id and must survive account removal
export const USER_RECORD_MODELS = ['Order', 'Review', 'UserCoupon', 'OfflineGiftClaim'];

const User = sequelize.define('User', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  customerCode: {
    type: DataTypes.STRING(20),
    unique: true,
    allowNull: true
  },
  name: {
    type: DataTypes.STRING(100),
    allowNull: false
  },
  slug: {
    type: DataTypes.STRING(150),
    unique: true,
    allowNull: false
  },
  phone: {
    type: DataTypes.STRING(20),
    unique: true,
    allowNull: false,
    validate: {
      is: /^\+?[\d\s\-\(\)]+$/ // Basic phone validation
    }
  },
  email: {
    type: DataTypes.STRING(100),
    unique: true,
    allowNull: true,
    validate: {
      isEmail: true
    }
  },
  role: {
    type: DataTypes.ENUM('customer', 'subadmin', 'admin'),
    defaultValue: 'customer'
  },
  dateOfBirth: {
    type: DataTypes.DATEONLY,
    allowNull: true
  },
  address: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: null,
    get() {
      let rawValue = this.getDataValue('address');
      if (!rawValue) return null;

      // Handle stringified JSON
      if (typeof rawValue === 'string') {
        try {
          rawValue = JSON.parse(rawValue);
        } catch (e) {
          // ignore
        }
      }

      // Ensure address is properly structured
      if (typeof rawValue === 'object') {
        return {
          street: rawValue.street || '',
          city: rawValue.city || rawValue.district || '',
          state: rawValue.state || '',
          pincode: rawValue.pincode || '',
          lat: rawValue.lat || null,
          lng: rawValue.lng || null,
          fullAddress: rawValue.fullAddress ||
            `${rawValue.street || ''}${rawValue.city ? `, ${rawValue.city}` : ''}${rawValue.pincode ? `, ${rawValue.pincode}` : ''}`
        };
      }
      return rawValue;
    },
    set(value) {
      if (typeof value === 'object' && value !== null) {
        // Ensure proper structure
        this.setDataValue('address', {
          street: value.street || '',
          city: value.city || value.district || '',
          state: value.state || '',
          pincode: value.pincode || '',
          lat: value.lat || null,
          lng: value.lng || null,
          fullAddress: value.fullAddress ||
            `${value.street || ''}${value.city ? `, ${value.city}` : ''}${value.pincode ? `, ${value.pincode}` : ''}`
        });
      } else {
        this.setDataValue('address', value);
      }
    }
  },
  additionalAddresses: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: [],
    get() {
      let rawValue = this.getDataValue('additionalAddresses');

      // Handle stringified JSON
      if (typeof rawValue === 'string') {
        try {
          rawValue = JSON.parse(rawValue);
        } catch (e) {
          rawValue = [];
        }
      }

      if (!rawValue || !Array.isArray(rawValue)) return [];

      return rawValue.map(addr => ({
        id: addr.id || String(Math.random()),
        name: addr.name || '',
        phone: addr.phone || '',
        street: addr.street || '',
        city: addr.city || '',
        state: addr.state || '',
        pincode: addr.pincode || '',
        lat: addr.lat || null,
        lng: addr.lng || null,
        isDefault: Boolean(addr.isDefault),
        type: addr.type || 'other',
        createdAt: addr.createdAt || new Date().toISOString(),
        updatedAt: addr.updatedAt || new Date().toISOString()
      }));
    },
    set(value) {
      if (!value || !Array.isArray(value)) {
        this.setDataValue('additionalAddresses', []);
      } else {
        const processedAddresses = value.map(addr => ({
          id: addr.id || String(Math.random()),
          name: addr.name || '',
          phone: addr.phone || '',
          street: addr.street || '',
          city: addr.city || '',
          state: addr.state || '',
          pincode: addr.pincode || '',
          lat: addr.lat || null,
          lng: addr.lng || null,
          isDefault: Boolean(addr.isDefault),
          type: addr.type || 'other',
          createdAt: addr.createdAt || new Date().toISOString(),
          updatedAt: addr.updatedAt || new Date().toISOString()
        }));
        this.setDataValue('additionalAddresses', processedAddresses);
      }
    }
  },
  isVerified: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    field: 'is_verified'
  },
  isActive: {
    type: DataTypes.BOOLEAN,
    defaultValue: true,
    field: 'is_active'
  },
  giftReceived: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    field: 'gift_received'
  },
  otpSendCount: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
    field: 'otp_send_count',
    comment: 'Number of times OTP sent today (max 3 per day)'
  },
  profileImage: {
    type: DataTypes.STRING(255),
    allowNull: true,
    field: 'profile_image'
  },
  expoPushToken: {
    type: DataTypes.STRING(255),
    allowNull: true,
    field: 'expo_push_token',
    comment: 'Old Expo push token (Expo push service, no longer used for sending)'
  },
  fcmToken: {
    type: DataTypes.STRING(512),
    allowNull: true,
    field: 'fcm_token',
    comment: 'Firebase Cloud Messaging device token for mobile push'
  },
  otpLastResetDate: {
    type: DataTypes.DATEONLY,
    allowNull: true,
    field: 'otp_last_reset_date',
    comment: 'Date when OTP send count was last reset'
  },
  createdAt: {
    type: DataTypes.DATE,
    field: 'created_at'
  },
  updatedAt: {
    type: DataTypes.DATE,
    field: 'updated_at'
  }
}, {
  tableName: 'users',
  timestamps: true,
  underscored: true,
  hooks: {
    // DB-001: never hard-delete a user that still owns financial / customer records.
    // Use services/userAnonymizer.js (removeOrAnonymizeUser) instead.
    beforeDestroy: async (user, options = {}) => {
      for (const name of USER_RECORD_MODELS) {
        const model = sequelize.models[name];
        if (!model) continue;
        const n = await model.count({ where: { userId: user.id }, transaction: options.transaction });
        if (n > 0) {
          const err = new Error(`User ${user.id} still has ${n} ${name} record(s); anonymise the user instead of deleting`);
          err.name = 'UserHasRecordsError';
          err.code = 'USER_HAS_RECORDS';
          throw err;
        }
      }
    },
    beforeCreate: async (user) => {
      // Generate slug if not provided
      if (!user.slug) {
        // PERF-005: one indexed lookup per candidate instead of loading every slug in the table
        user.slug = await generateUniqueSlug(user.name, async (s) => (await User.count({ where: { slug: s } })) > 0);
      }

      // Generate customer code for customers
      if (user.role === 'customer' && !user.customerCode) {
        const timestamp = Date.now().toString().slice(-6);
        const random = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
        user.customerCode = `CUST${timestamp}${random}`;
      }

      // Ensure additionalAddresses is an array
      if (user.additionalAddresses === null || user.additionalAddresses === undefined) {
        user.additionalAddresses = [];
      }
    },
    beforeUpdate: async (user) => {
      // Ensure additionalAddresses is always an array
      if (user.additionalAddresses === null || user.additionalAddresses === undefined) {
        user.additionalAddresses = [];
      }

      // Ensure each address has required fields
      if (Array.isArray(user.additionalAddresses)) {
        user.additionalAddresses = user.additionalAddresses.map(addr => {
          if (!addr.id) {
            addr.id = crypto.randomUUID ? crypto.randomUUID() :
              Date.now().toString(36) + Math.random().toString(36).substr(2);
          }
          if (!addr.createdAt) addr.createdAt = new Date().toISOString();
          addr.updatedAt = new Date().toISOString();
          return addr;
        });
      }
    },
    afterFind: async (users) => {
      // Ensure all users have proper address structure
      const processUser = (user) => {
        if (!user) return;

        if (user.additionalAddresses === null || user.additionalAddresses === undefined) {
          user.additionalAddresses = [];
        }

        // Convert to plain object if needed
        if (user.dataValues) {
          user.dataValues.additionalAddresses = user.additionalAddresses;
        }
      };

      if (Array.isArray(users)) {
        users.forEach(processUser);
      } else {
        processUser(users);
      }
    }
  }
});

// Device push tokens are server-side only: never sent back in API responses
const baseToJSON = User.prototype.toJSON;
User.prototype.toJSON = function toJSON() {
  const values = baseToJSON.call(this);
  delete values.fcmToken;
  delete values.expoPushToken;
  return values;
};

export default User;