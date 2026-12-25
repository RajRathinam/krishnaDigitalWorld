import { auditAction } from '../utils/audit.js'; // TECH-005
import express from 'express';
import { 
  getDashboardStats,
  sendBirthdayWishes,
  broadcastCoupon,
  getUserAnalytics,
  exportUsers,
  searchUsers,
  getUserDetails,
  updateUser,
  toggleUserStatus,
  deleteUser,
  getUserOrdersAdmin,
  getUserReviewsAdmin,
  getUserCartAdmin,
  getCustomerAnalytics,
  testStats // Add this
} from '../controllers/adminController.js';
import { listPushCampaigns, sendPushCampaign, uploadPushImageHandler, deletePushImage } from '../controllers/pushNotificationController.js';
import { uploadPushImage, processUploadedFiles } from '../middleware/upload.js';
import { authenticate, requireAdminOrSubadmin } from '../middleware/auth.js';
import { requirePermission } from '../middleware/permissions.js'; // SEC-017
import { adminLimiter, exportLimiter } from '../middleware/rateLimiter.js';

const router = express.Router();

// Apply admin/subadmin authentication and rate limiting to all routes
router.use(authenticate, requireAdminOrSubadmin, adminLimiter);

// Dashboard routes
router.get('/stats', requirePermission('dashboard.view'), getDashboardStats);
router.get('/stats/test', requirePermission('dashboard.view'), testStats); // Add test route
router.post('/send-birthday-wishes', requirePermission('birthdays.manage'), auditAction('birthday.wishes_all', { entity: 'Birthday', idParam: 'id' }), sendBirthdayWishes);
router.post('/broadcast-coupon', requirePermission('coupons.manage'), auditAction('coupon.broadcast', { entity: 'Coupon', idParam: 'id' }), broadcastCoupon);

// User management routes
// Add this route
router.get('/users/analytics/customers', requirePermission('users.manage'), getCustomerAnalytics);
router.get('/users/analytics', requirePermission('users.manage'), getUserAnalytics);
router.get('/users/export', requirePermission('users.manage'), exportLimiter, exportUsers);
router.get('/users/search', requirePermission('customers.view'), searchUsers);
router.get('/users/:id', requirePermission('customers.view'), getUserDetails);
router.put('/users/:id', requirePermission('users.manage'), auditAction('user.update', { entity: 'User', idParam: 'id' }), updateUser);
router.put('/users/:id/status', requirePermission('users.manage'), auditAction('user.status', { entity: 'User', idParam: 'id' }), toggleUserStatus);
router.delete('/users/:id', requirePermission('users.manage'), auditAction('user.delete', { entity: 'User', idParam: 'id' }), deleteUser);
router.get('/users/:id/orders', requirePermission('customers.view'), getUserOrdersAdmin);
router.get('/users/:id/reviews', requirePermission('customers.view'), getUserReviewsAdmin);
router.get('/users/:id/cart', requirePermission('customers.view'), getUserCartAdmin);

// Custom push notifications (Firebase Cloud Messaging)
router.get('/push-notifications', requirePermission('notifications.send'), listPushCampaigns);
router.post('/push-notifications', requirePermission('notifications.send'), auditAction('notification.send', { entity: 'PushCampaign' }), sendPushCampaign);
router.post('/push-notifications/image', requirePermission('notifications.send'), uploadPushImage, processUploadedFiles, uploadPushImageHandler);
router.delete('/push-notifications/image', requirePermission('notifications.send'), deletePushImage);
// In adminRoutes.js
router.get('/test-stats', requirePermission('dashboard.view'), testStats);
export default router;