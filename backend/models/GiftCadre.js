import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

/**
 * Gift cadre master (admin > Gift Cadres & QR): which bill amounts belong to which cadre.
 * Only the upper limit is stored; a cadre starts where the one below it ends, so ranges can never overlap or leave a gap.
 * `code` is what gifts.cadre and the printed QR hold. It never changes, so renaming a cadre keeps its printed QR working.
 */
const GiftCadre = sequelize.define('GiftCadre', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  code: { type: DataTypes.STRING(40), allowNull: false, unique: 'uq_gift_cadres_code' },
  name: { type: DataTypes.STRING(60), allowNull: false },
  maxAmount: { type: DataTypes.DECIMAL(10, 2), allowNull: true, comment: 'Up to and including this bill amount; empty = no upper limit' },
}, {
  tableName: 'gift_cadres',
  timestamps: true,
});

export default GiftCadre;
