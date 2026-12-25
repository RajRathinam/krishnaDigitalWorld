import { auditAction } from '../utils/audit.js'; // TECH-005
import express from 'express';
import {
  getProducts,
  getProduct,
  getProductsByCategory,
  createProduct,
  updateProduct,
  deleteProduct,
  getFeaturedProducts,
  getBestSellers,
  getDealOfTheDay,
  getNewArrivals,
  getRelatedProducts,
  updateProductStock
} from '../controllers/productController.js';
import { authenticate, optionalAuthenticate } from '../middleware/auth.js';
import { requirePermission } from '../middleware/permissions.js'; // SEC-017
import { uploadProductImages, processUploadedFiles, validateProductImages, handleUploadError } from '../middleware/upload.js';
import { productOwnerOrAdmin } from '../middleware/ownerOrAdmin.js';

const router = express.Router();

// Public routes
// optionalAuthenticate: staff (admin panel) get the larger page-size cap, everyone else max 100 (PERF-001)
router.get('/', optionalAuthenticate, getProducts);
router.get('/featured', getFeaturedProducts);
router.get('/best-sellers', getBestSellers);
router.get('/deal-of-the-day', getDealOfTheDay);
router.get('/new-arrivals', getNewArrivals);
router.get('/category/:categorySlug', getProductsByCategory);
router.get('/:identifier', getProduct);
router.get('/:id/related', getRelatedProducts);

// Protected routes
router.post(
  '/',
  authenticate,
  requirePermission('products.manage'),
  uploadProductImages(),
  handleUploadError,
  processUploadedFiles,
  validateProductImages,
  auditAction('product.create', { entity: 'Product', idParam: 'id' }), createProduct
);

router.put(
  '/:id',
  authenticate,
  requirePermission('products.manage'),
  uploadProductImages(),
  handleUploadError,
  processUploadedFiles,
  auditAction('product.update', { entity: 'Product', idParam: 'id' }), updateProduct
);

router.delete('/:id', authenticate, requirePermission('products.manage'), auditAction('product.delete', { entity: 'Product', idParam: 'id' }), deleteProduct);
router.put('/:id/stock', authenticate, requirePermission('products.manage'), auditAction('product.stock', { entity: 'Product', idParam: 'id' }), updateProductStock);

export default router;