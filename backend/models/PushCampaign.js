import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

/**
 * A custom push notification sent from the admin panel (one row per send).
 * Each targeted user also gets a row in `notifications` (type 'custom') so it shows in the app's notification list.
 */
const PushCampaign = sequelize.define('PushCampaign', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  title: {
    type: DataTypes.STRING(100),
    allowNull: false
  },
  body: {
    type: DataTypes.STRING(500),
    allowNull: false
  },
  imageUrl: {
    type: DataTypes.STRING(500),
    allowNull: true
  },
  link: {
    type: DataTypes.STRING(500),
    allowNull: true,
    comment: 'In-app route starting with / or an https:// URL, opened when the notification is tapped'
  },
  target: {
    type: DataTypes.ENUM('all', 'selected'),
    allowNull: false,
    defaultValue: 'all'
  },
  targetUserIds: {
    type: DataTypes.JSON,
    allowNull: true
  },
  totalUsers: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
    comment: 'Users who got the notification in their in-app list'
  },
  tokenCount: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
    comment: 'Users with a device token (push attempted)'
  },
  successCount: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0
  },
  failureCount: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0
  },
  status: {
    type: DataTypes.ENUM('sending', 'sent', 'partial', 'failed'),
    allowNull: false,
    defaultValue: 'sending'
  },
  errorMessage: {
    type: DataTypes.STRING(500),
    allowNull: true
  },
  sentBy: {
    type: DataTypes.INTEGER,
    allowNull: true
  }
}, {
  tableName: 'push_campaigns',
  timestamps: true,
  indexes: [
    { name: 'idx_push_campaigns_created', fields: ['created_at'] }
  ]
});

export default PushCampaign;
