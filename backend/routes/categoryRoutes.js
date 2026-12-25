import { auditAction } from '../utils/audit.js'; // TECH-005
// routes/categoryRoutes.js
import express from 'express';
import multer from 'multer';
import path from 'path'; // <-- ADD THIS IMPORT
import { fileURLToPath } from 'url'; // <-- ADD THIS IMPORT
import {
  getCategories,
  getCategory,
  createCategory,
  updateCategory,
  deleteCategory,
  updateCategoryStatus
} from '../controllers/categoryController.js';
import { authenticate } from '../middleware/auth.js';
import { requirePermission } from '../middleware/permissions.js'; // SEC-017
import { guardUploads } from '../utils/imageGuard.js'; // SEC-016
import { IMAGE_MAX_BYTES } from '../config/uploadLimits.js'; // FILE-008
import { 
  fileFilter,
  handleCategoryUploadError 
} from '../middleware/categoryUpload.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const router = express.Router();

// Create uploads directories if they don't exist
import { uploadsSubdir } from '../config/uploadPaths.js'; // FILE-007
const categoriesUploadDir = uploadsSubdir('categories');
const subcategoriesUploadDir = uploadsSubdir('subcategories');

// Configure multer for both field types
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      if (file.fieldname === 'categoryImage') {
        cb(null, categoriesUploadDir);
      } else if (file.fieldname === 'subcategoryImages') {
        cb(null, subcategoriesUploadDir);
      } else {
        cb(null, uploadsSubdir()); // FILE-007: absolute uploads folder
      }
    },
    filename: (req, file, cb) => {
      const timestamp = Date.now();
      const cleanName = file.originalname.split('.')[0].replace(/[^a-zA-Z0-9]/g, '_');
      const ext = path.extname(file.originalname);
      
      if (file.fieldname === 'categoryImage') {
        cb(null, `category-${timestamp}_${cleanName}${ext}`);
      } else if (file.fieldname === 'subcategoryImages') {
        cb(null, `subcategory-${timestamp}_${cleanName}${ext}`);
      } else {
        cb(null, `file-${timestamp}_${cleanName}${ext}`);
      }
    }
  }),
  fileFilter: fileFilter,
  limits: { 
    fileSize: IMAGE_MAX_BYTES, // FILE-008: was 50MB with a "5MB" comment
    files: 21 // 1 category image + 20 subcategory images
  }
});

// Public routes
router.get('/', getCategories);
router.get('/:id', getCategory);

// Admin routes - use fields() to handle both file types together
router.post(
  '/', 
  authenticate, 
  requirePermission('catalog.manage'),
  (req, res, next) => {
    upload.fields([
      { name: 'categoryImage', maxCount: 1 },
      { name: 'subcategoryImages', maxCount: 20 }
    ])(req, res, (err) => {
      if (err) {
        console.error('Multer error:', err);
        return handleCategoryUploadError(err, req, res, next);
      }
      guardUploads()(req, res, next); // SEC-016: magic-byte check + re-encode
    });
  },
  auditAction('category.create', { entity: 'Category', idParam: 'id' }), createCategory
);

router.put(
  '/:id', 
  authenticate, 
  requirePermission('catalog.manage'),
  (req, res, next) => {
    upload.fields([
      { name: 'categoryImage', maxCount: 1 },
      { name: 'subcategoryImages', maxCount: 20 }
    ])(req, res, (err) => {
      if (err) {
        console.error('Multer error:', err);
        return handleCategoryUploadError(err, req, res, next);
      }
      guardUploads()(req, res, next); // SEC-016: magic-byte check + re-encode
    });
  },
  auditAction('category.update', { entity: 'Category', idParam: 'id' }), updateCategory
);

router.delete('/:id', authenticate, requirePermission('catalog.manage'), auditAction('category.delete', { entity: 'Category', idParam: 'id' }), deleteCategory);
router.patch('/:id/status', authenticate, requirePermission('catalog.manage'), auditAction('category.status', { entity: 'Category', idParam: 'id' }), updateCategoryStatus);

export default router;