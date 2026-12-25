// models/ReviewVote.js
// LOG-015: one "helpful" vote per customer and review. The table is created by sequelize.sync() at the next server start
// (CREATE TABLE IF NOT EXISTS; sync runs with alter:false, so nothing existing is changed).
import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

const ReviewVote = sequelize.define('ReviewVote', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  reviewId: {
    type: DataTypes.INTEGER,
    allowNull: false,
    field: 'review_id'
  },
  userId: {
    type: DataTypes.INTEGER,
    allowNull: false,
    field: 'user_id'
  }
}, {
  tableName: 'review_votes',
  underscored: true,
  timestamps: true,
  updatedAt: false,
  indexes: [
    { unique: true, fields: ['review_id', 'user_id'], name: 'uniq_review_votes_review_user' }
  ]
});

export default ReviewVote;
