import express from 'express';
import {
  createOrder,
  getOrders,
  getOrder,
  cancelOrder,
  trackOrder,
  getOrderByNumber,
  scanOrderGift,
  markGiftPopupSeen
} from '../controllers/orderController.js';
import { authenticate } from '../middleware/auth.js';
import { validateOrderData } from '../middleware/validation.js';
import { giftClaimLimiter, trackOrderLimiter } from '../middleware/rateLimiter.js';

const router = express.Router();

// Public route
router.get('/track/:trackingId', trackOrderLimiter, trackOrder);

// Protected routes (any authenticated user)
router.use(authenticate);

router.post('/', validateOrderData, createOrder);
router.get('/', getOrders);
router.get('/number/:orderNumber', getOrderByNumber);
router.get('/:id', getOrder);
router.put('/:id/cancel', cancelOrder);
router.post('/:id/scan-gift', giftClaimLimiter, scanOrderGift);
router.post('/:id/gift-popup-seen', markGiftPopupSeen);

export default router;