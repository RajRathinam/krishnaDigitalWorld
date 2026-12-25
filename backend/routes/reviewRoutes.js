import express from 'express';
import {
  getProductReviews,
  createReview,
  updateReview,
  deleteReview,
  markHelpful,
  getMyReviews,
  getAllReviewsAdmin,
  setReviewApproval
} from '../controllers/reviewController.js';
import { authenticate, requireCustomer } from '../middleware/auth.js';
import { requirePermission } from '../middleware/permissions.js'; // SEC-017
import { validateReviewData } from '../middleware/validation.js';
import { reviewOwnerOrAdmin } from '../middleware/ownerOrAdmin.js';

const router = express.Router();

// Public routes
router.get('/products/:productId/reviews', getProductReviews);

// Moderation (admin / subadmin) - registered before the customer-only middleware below (LOG-014)
router.get('/admin/all', authenticate, requirePermission('reviews.moderate'), getAllReviewsAdmin);
router.put('/admin/:id/approval', authenticate, requirePermission('reviews.moderate'), setReviewApproval);

// Protected routes (customer only)
router.use(authenticate, requireCustomer);

router.post('/', validateReviewData, createReview);
router.get('/my-reviews', getMyReviews);
router.put('/:id', reviewOwnerOrAdmin, updateReview);
router.delete('/:id', reviewOwnerOrAdmin, deleteReview);
router.post('/:id/helpful', markHelpful);

export default router;