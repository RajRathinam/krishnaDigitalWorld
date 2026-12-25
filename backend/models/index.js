// models/index.js
import sequelize from '../config/database.js';
import User from './User.js';
import Otp from './Otp.js';
import Category from './Category.js';
import Brand from './Brand.js';
import Product from './Product.js';
import Cart from './Cart.js';
import Order from './Order.js';
import Review from './Review.js';
import ReviewVote from './ReviewVote.js'; // LOG-015
import TokenRevocation from './TokenRevocation.js'; // SEC-011
import AuditLog from './AuditLog.js'; // TECH-005
import Coupon from './Coupon.js';
import UserCoupon from './UserCoupon.js';
import Model from './Model.js';
import ShopInfo from './ShopInfo.js';
import HeroSlider from './HeroSlider.js';
import Sequelize from 'sequelize';
// Add to your models/index.js
import Advertisement from './Advertisement.js';
import Gift from './Gift.js';
import GiftCadre from './GiftCadre.js';
import OfflineGiftClaim from './OfflineGiftClaim.js';
import Notification from './Notification.js';
import PushCampaign from './PushCampaign.js';
import FestivalTheme from './FestivalTheme.js';

// Add associations if needed
Advertisement.belongsTo(User, { as: 'creator', foreignKey: 'createdBy' });
User.hasMany(Advertisement, { as: 'advertisements', foreignKey: 'createdBy' });
// Define associations - ONLY ONCE PER ASSOCIATION

// User associations
User.hasMany(Product, { foreignKey: 'sellerId', as: 'products' });
User.hasOne(Cart, { foreignKey: 'userId', as: 'cart' });
User.hasMany(Order, { foreignKey: 'userId', as: 'orders', onDelete: 'RESTRICT', onUpdate: 'CASCADE' }); // DB-001
User.hasMany(Review, { foreignKey: 'userId', as: 'reviews', onDelete: 'RESTRICT', onUpdate: 'CASCADE' }); // DB-001
User.hasMany(UserCoupon, { foreignKey: 'userId', as: 'userCoupons', onDelete: 'RESTRICT', onUpdate: 'CASCADE' }); // DB-001
User.hasMany(Otp, { foreignKey: 'phone', sourceKey: 'phone', as: 'otps' });

// Product associations - UPDATED: Remove subcategory foreign key association
Product.belongsTo(User, { foreignKey: 'sellerId', as: 'seller' });
Product.belongsTo(Category, { foreignKey: 'categoryId', as: 'category' });
// REMOVED: Product.belongsTo(Category, { foreignKey: 'subcategoryId', as: 'subcategory' });
Product.belongsTo(Brand, { foreignKey: 'brandId', as: 'brand' });

// REMOVED: Category.hasMany(Product, { foreignKey: 'subcategoryId', as: 'subProducts' });
Product.hasMany(Review, { foreignKey: 'productId', as: 'reviews' });

// Cart associations
Cart.belongsTo(User, { foreignKey: 'userId', as: 'user' });

// Order associations
Order.belongsTo(User, { foreignKey: 'userId', as: 'user', onDelete: 'RESTRICT', onUpdate: 'CASCADE' }); // DB-001
Order.belongsTo(Coupon, { foreignKey: 'couponId', as: 'coupon' });
Order.belongsTo(Gift, { foreignKey: 'giftId', as: 'gift' });
Gift.hasMany(Order, { foreignKey: 'giftId', as: 'orders' });

// Review associations
Review.belongsTo(Product, { foreignKey: 'productId', as: 'product' });
Review.belongsTo(User, { foreignKey: 'userId', as: 'user', onDelete: 'RESTRICT', onUpdate: 'CASCADE' }); // DB-001

// Coupon associations
Coupon.hasMany(Order, { foreignKey: 'couponId', as: 'orders' });
Coupon.hasMany(UserCoupon, { foreignKey: 'couponId', as: 'userCoupons' });

// UserCoupon associations
UserCoupon.belongsTo(User, { foreignKey: 'userId', as: 'user', onDelete: 'RESTRICT', onUpdate: 'CASCADE' }); // DB-001
UserCoupon.belongsTo(Coupon, { foreignKey: 'couponId', as: 'coupon' });
UserCoupon.belongsTo(Order, { foreignKey: 'orderId', as: 'order' });

// Category associations - UPDATED: Added subcategories field reference
Category.hasMany(Product, { foreignKey: 'categoryId', as: 'products' });
Category.hasMany(Model, { foreignKey: 'categoryId', as: 'models' });
Category.belongsTo(Category, { foreignKey: 'parentId', as: 'parent' });

// Brand associations
Brand.hasMany(Product, { foreignKey: 'brandId', as: 'products' });
Brand.hasMany(Model, { foreignKey: 'brandId', as: 'models' });

// Model associations
Model.belongsTo(Brand, { foreignKey: 'brandId', as: 'brand' });
Model.belongsTo(Category, { foreignKey: 'categoryId', as: 'category' });

// OTP associations
Otp.belongsTo(User, { foreignKey: 'phone', targetKey: 'phone', as: 'user' });

// OfflineGiftClaim associations
OfflineGiftClaim.belongsTo(User, { foreignKey: 'userId', as: 'user' });
OfflineGiftClaim.belongsTo(Gift, { foreignKey: 'giftId', as: 'gift' });

// Notification associations
Notification.belongsTo(User, { foreignKey: 'userId', as: 'user' });
User.hasMany(Notification, { foreignKey: 'userId', as: 'notifications' });

// Admin push notification campaigns
PushCampaign.belongsTo(User, { foreignKey: 'sentBy', as: 'sender', constraints: false });

// Export all models individually
export {
  sequelize,
  Sequelize,
  User,
  Otp,
  Category,
  Brand,
  Product,
  Cart,
  Order,
  Review,
  ReviewVote,
  TokenRevocation,
  AuditLog,
  Coupon,
  UserCoupon,
  Model,
  ShopInfo,
  HeroSlider,
  Advertisement,
  Gift,
  GiftCadre,
  OfflineGiftClaim,
  Notification,
  PushCampaign,
  FestivalTheme
};