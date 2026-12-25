import { auditAction } from '../utils/audit.js'; // TECH-005
import express from 'express';
import {
  getGifts,
  getGift,
  createGift,
  updateGift,
  deleteGift,
  scanOfflineGift,
  getOfflineClaims,
  updateClaimStatus,
  getMyClaimedGifts
} from '../controllers/giftController.js';
import { getGiftCadres, saveGiftCadres } from '../controllers/giftCadreController.js';
import { authenticate } from '../middleware/auth.js';
import { requirePermission } from '../middleware/permissions.js'; // SEC-017
import { uploadSingleImage, processUploadedFiles } from '../middleware/upload.js';

const router = express.Router();

// Offline scan (User needs to be authenticated)
router.post(
  '/scan-offline',
  authenticate,
  uploadSingleImage('profileImage', 'profiles'),
  processUploadedFiles,
  scanOfflineGift
);

// Logged-in user's own claimed gifts (must come before the /:id param route)
router.get('/my-claims', authenticate, getMyClaimedGifts);

// Admin claims routes
router.get('/claims', authenticate, requirePermission('gifts.manage'), getOfflineClaims);
router.put('/claims/:id', authenticate, requirePermission('gifts.manage'), auditAction('gift.claim_status', { entity: 'OfflineGiftClaim', idParam: 'id' }), updateClaimStatus);

// Cadre master and store QRs (must come before the /:id param routes)
router.get('/cadres', authenticate, requirePermission('gifts.manage'), getGiftCadres);
router.put('/cadres', authenticate, requirePermission('gifts.manage'), auditAction('gift.cadres', { entity: 'GiftCadre' }), saveGiftCadres);

// Public/Admin routes
router.get('/', getGifts);
router.get('/:id', getGift);

// Admin routes

router.post(
  '/',
  authenticate,
  requirePermission('gifts.manage'),
  uploadSingleImage('image', 'gifts'),
  processUploadedFiles,
  auditAction('gift.create', { entity: 'Gift', idParam: 'id' }), createGift
);
router.put(
  '/:id',
  authenticate,
  requirePermission('gifts.manage'),
  uploadSingleImage('image', 'gifts'),
  processUploadedFiles,
  auditAction('gift.update', { entity: 'Gift', idParam: 'id' }), updateGift
);
router.delete('/:id', authenticate, requirePermission('gifts.manage'), auditAction('gift.delete', { entity: 'Gift', idParam: 'id' }), deleteGift);

export default router;
