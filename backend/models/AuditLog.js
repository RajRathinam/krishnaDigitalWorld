// models/AuditLog.js
// TECH-005: who did what to which record. Written for critical admin actions (utils/audit.js), never edited afterwards.
// The table is created by sequelize.sync() at the next server start (nothing existing is altered).
import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

const AuditLog = sequelize.define('AuditLog', {
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  actorId: { type: DataTypes.INTEGER, allowNull: true, field: 'actor_id' },
  actorRole: { type: DataTypes.STRING(20), allowNull: true, field: 'actor_role' },
  action: { type: DataTypes.STRING(80), allowNull: false },
  entity: { type: DataTypes.STRING(60), allowNull: true },
  entityId: { type: DataTypes.STRING(64), allowNull: true, field: 'entity_id' },
  details: { type: DataTypes.JSON, allowNull: true },
  statusCode: { type: DataTypes.INTEGER, allowNull: true, field: 'status_code' },
  ip: { type: DataTypes.STRING(64), allowNull: true },
  requestId: { type: DataTypes.STRING(64), allowNull: true, field: 'request_id' }
}, {
  tableName: 'audit_logs',
  underscored: true,
  timestamps: true,
  updatedAt: false,
  indexes: [
    { name: 'idx_audit_created', fields: ['created_at'] },
    { name: 'idx_audit_actor', fields: ['actor_id', 'created_at'] },
    { name: 'idx_audit_entity', fields: ['entity', 'entity_id'] }
  ]
});

export default AuditLog;
