import { auditAction } from '../utils/audit.js'; // TECH-005
import express from 'express';
import {
  getAllOrders,
  getOrderDetails,
  updateOrderStatus,
  updatePaymentStatus,
  getOrderStats,
  searchOrders
} from '../controllers/adminOrderController.js';
import { authenticate } from '../middleware/auth.js';
import { requirePermission } from '../middleware/permissions.js'; // SEC-017

const router = express.Router();

// All routes require admin authentication
router.use(authenticate, requirePermission('orders.manage'));

router.get('/', getAllOrders);
router.get('/stats', getOrderStats);
router.get('/search', searchOrders);
router.get('/:id', getOrderDetails);
router.put('/:id/status', auditAction('order.status', { entity: 'Order', idParam: 'id' }), updateOrderStatus);
router.put('/:id/payment', auditAction('order.payment_status', { entity: 'Order', idParam: 'id' }), updatePaymentStatus);

export default router;