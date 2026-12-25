import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

const OfflineGiftClaim = sequelize.define('OfflineGiftClaim', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  userId: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  giftId: {
    type: DataTypes.INTEGER,
    allowNull: true
  },
  status: {
    type: DataTypes.STRING(20),
    allowNull: false
  },
  billNumber: {
    type: DataTypes.STRING(100),
    allowNull: true
  },
  purchasedAmount: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: true
  }
}, {
  tableName: 'offline_gift_claims',
  timestamps: true,
  // PERF-008: indexes for the frequent filters and sorts (the same ones scripts/db008_add_indexes.js adds to an existing database)
  indexes: [
    { name: 'idx_claims_user_created', fields: ['user_id', 'created_at'] },
    { name: 'idx_claims_created', fields: ['created_at'] }
  ]
});

export default OfflineGiftClaim;
