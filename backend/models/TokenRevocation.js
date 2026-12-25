// models/TokenRevocation.js
// SEC-011: sessions that were ended before their token expired. One row either revokes ONE token (jti, a logout) or every token of a
// user issued up to a moment (revoke_before, ms since epoch: role change, "log out everywhere"). expires_at = when the revoked token(s)
// would have expired anyway, after which the row is useless and is purged.
// The table is created by sequelize.sync() at the next server start (CREATE TABLE IF NOT EXISTS, nothing existing is altered).
import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

const TokenRevocation = sequelize.define('TokenRevocation', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  userId: { type: DataTypes.INTEGER, allowNull: false, field: 'user_id' },
  jti: { type: DataTypes.STRING(64), allowNull: true },
  revokeBefore: { type: DataTypes.BIGINT, allowNull: true, field: 'revoke_before' },
  expiresAt: { type: DataTypes.DATE, allowNull: false, field: 'expires_at' }
}, {
  tableName: 'token_revocations',
  underscored: true,
  timestamps: true,
  updatedAt: false,
  indexes: [
    { name: 'idx_token_revocations_user', fields: ['user_id'] },
    { name: 'idx_token_revocations_jti', fields: ['jti'] },
    { name: 'idx_token_revocations_expires', fields: ['expires_at'] }
  ]
});

export default TokenRevocation;
