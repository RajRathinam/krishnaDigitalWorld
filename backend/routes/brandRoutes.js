import { auditAction } from '../utils/audit.js'; // TECH-005
import express from 'express';
import {
  getBrands,
  getBrand,
  createBrand,
  updateBrand,
  deleteBrand
} from '../controllers/brandController.js';
import { authenticate } from '../middleware/auth.js';
import { requirePermission } from '../middleware/permissions.js'; // SEC-017
import { uploadSingleImage, processUploadedFiles } from '../middleware/upload.js';

const router = express.Router();

// Public routes
router.get('/', getBrands);
router.get('/:id', getBrand);

// Admin routes
router.post(
  '/',
  authenticate,
  requirePermission('catalog.manage'),
  uploadSingleImage('logo', 'brands'),
  processUploadedFiles,
  auditAction('brand.create', { entity: 'Brand', idParam: 'id' }), createBrand
);
router.put(
  '/:id',
  authenticate,
  requirePermission('catalog.manage'),
  uploadSingleImage('logo', 'brands'),
  processUploadedFiles,
  auditAction('brand.update', { entity: 'Brand', idParam: 'id' }), updateBrand
);
router.delete('/:id', authenticate, requirePermission('catalog.manage'), auditAction('brand.delete', { entity: 'Brand', idParam: 'id' }), deleteBrand);

export default router;