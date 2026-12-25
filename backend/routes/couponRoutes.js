import { auditAction } from '../utils/audit.js'; // TECH-005
import express from 'express';
import { couponValidateLimiter } from '../middleware/rateLimiter.js';
import {
  getAllCoupons,
  createCoupon,
  getCouponDetails,
  updateCoupon,
  toggleCouponStatus,
  deleteCoupon,
  getCouponStats,
  assignCouponToUser,
  getUserCoupons,
  deleteUserCoupon,
  getAllUserCoupons,
  validateCouponForCart,
  getMyCoupons,
  getUnnotifiedCoupons,
  markCouponAsNotified
} from '../controllers/couponController.js';
import { authenticate, requireAdmin, requireCustomer } from '../middleware/auth.js';
import { requirePermission } from '../middleware/permissions.js'; // SEC-017
import { validateCouponData } from '../middleware/validation.js';

const router = express.Router();

// ========== ADMIN ROUTES ==========
// IMPORTANT: Specific routes must come BEFORE parameterized routes

// 1. STATS ROUTE (most specific)
router.get('/admin/stats', authenticate, requirePermission('coupons.manage'), getCouponStats);

// 2. USER COUPON MANAGEMENT ROUTES (specific)
router.get('/admin/user-coupons', authenticate, requirePermission('coupons.manage'), getAllUserCoupons);
router.post('/admin/users/:userId/assign-coupon', authenticate, requirePermission('coupons.manage'), auditAction('coupon.assign', { entity: 'User', idParam: 'userId' }), assignCouponToUser);
router.get('/admin/users/:userId/coupons', authenticate, requirePermission('coupons.manage'), getUserCoupons);
router.delete('/admin/users/:userId/coupons/:userCouponId', authenticate, requireAdmin, auditAction('coupon.unassign', { entity: 'UserCoupon', idParam: 'userCouponId' }), deleteUserCoupon);

// 3. COUPON CRUD ROUTES (parameterized - must come last)
router.get('/admin', authenticate, requirePermission('coupons.manage'), getAllCoupons);
router.post('/admin', authenticate, requirePermission('coupons.manage'), validateCouponData, auditAction('coupon.create', { entity: 'Coupon', idParam: 'id' }), createCoupon);
router.get('/admin/:id', authenticate, requirePermission('coupons.manage'), getCouponDetails);
router.put('/admin/:id', authenticate, requirePermission('coupons.manage'), auditAction('coupon.update', { entity: 'Coupon', idParam: 'id' }), updateCoupon);
router.put('/admin/:id/status', authenticate, requirePermission('coupons.manage'), auditAction('coupon.status', { entity: 'Coupon', idParam: 'id' }), toggleCouponStatus);
router.delete('/admin/:id', authenticate, requireAdmin, auditAction('coupon.delete', { entity: 'Coupon', idParam: 'id' }), deleteCoupon);

// ========== CUSTOMER ROUTES ==========
router.post('/validate', authenticate, requireCustomer, couponValidateLimiter, validateCouponForCart);
router.get('/my-coupons', authenticate, requireCustomer, getMyCoupons);
router.get('/unnotified', authenticate, requireCustomer, getUnnotifiedCoupons);
router.put('/:userCouponId/notify', authenticate, requireCustomer, markCouponAsNotified);

export default router;