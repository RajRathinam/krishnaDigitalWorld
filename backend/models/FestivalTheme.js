import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

/**
 * A festival theme of the mobile app (admin > Festival Themes). One row per festival (seeded from utils/festivalPresets.js).
 * The app shows the theme that is switched on and whose dates include today (shop time zone); with several, the highest priority.
 */
const FestivalTheme = sequelize.define('FestivalTheme', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  festivalKey: { type: DataTypes.STRING(40), allowNull: false, unique: 'uq_festival_themes_key', comment: 'Preset key, e.g. pongal, deepavali' },
  name: { type: DataTypes.STRING(80), allowNull: false },
  tamilName: { type: DataTypes.STRING(120), allowNull: true },
  sortOrder: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  isEnabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  startDate: { type: DataTypes.DATEONLY, allowNull: true, comment: 'First day shown (shop time zone); empty = from now' },
  endDate: { type: DataTypes.DATEONLY, allowNull: true, comment: 'Last day shown (inclusive); empty = until switched off' },
  priority: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0, comment: 'Higher wins when two festivals overlap' },
  greeting: { type: DataTypes.STRING(150), allowNull: true },
  headline: { type: DataTypes.STRING(80), allowNull: true },
  subtitle: { type: DataTypes.STRING(160), allowNull: true },
  offerText: { type: DataTypes.STRING(40), allowNull: true },
  ctaText: { type: DataTypes.STRING(30), allowNull: true },
  ctaLink: { type: DataTypes.STRING(500), allowNull: true },
  cartMessage: { type: DataTypes.STRING(200), allowNull: true },
  cartGoalAmount: { type: DataTypes.DECIMAL(10, 2), allowNull: true, comment: 'Optional: cart progress bar target (display only)' },
  screens: { type: DataTypes.JSON, allowNull: true, comment: '{ home, shop, cart, account, intro } booleans' },
  colors: { type: DataTypes.JSON, allowNull: true, comment: '{ primary, secondary, accent, background, text } #RRGGBB' },
  animations: { type: DataTypes.JSON, allowNull: true, comment: 'Bundled animation name per slot' },
  customLottie: { type: DataTypes.JSON, allowNull: true, comment: 'Uploaded Lottie JSON (/uploads/festival/...) or https link per slot' },
  giftSound: { type: DataTypes.STRING(500), allowNull: true, comment: 'Uploaded sound (/uploads/festival/...) of the gift won screen; empty = the app\'s own cracker sound' },
  updatedBy: { type: DataTypes.INTEGER, allowNull: true },
}, {
  tableName: 'festival_themes',
  timestamps: true,
  indexes: [
    { name: 'idx_festival_themes_live', fields: ['is_enabled', 'start_date', 'end_date'] },
  ],
});

export default FestivalTheme;
