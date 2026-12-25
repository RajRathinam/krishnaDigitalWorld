import { auditAction } from '../utils/audit.js'; // TECH-005
import express from 'express';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import {
  getAdvertisements,
  getAdvertisement,
  createAdvertisement,
  updateAdvertisement,
  deleteAdvertisement,
  updateAdvertisementStatus,
  incrementAdViews,
  incrementAdClicks,
  getActiveAdvertisements
} from '../controllers/advertisementController.js';
import { adEventLimiter } from '../middleware/rateLimiter.js'; // SEC-019
import { guardUploads } from '../utils/imageGuard.js'; // SEC-016
import { authenticate, requireAdmin } from '../middleware/auth.js';
import { requirePermission } from '../middleware/permissions.js'; // SEC-017
import { fileFilter } from '../middleware/upload.js';
import { uploadsSubdir } from '../config/uploadPaths.js'; // FILE-007

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const router = express.Router();

// Create uploads directory for ads videos
const adsVideoDir = uploadsSubdir('ads-videos'); // FILE-007
const adsThumbnailDir = uploadsSubdir('ads-thumbnails');

// Configure multer for video uploads
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      if (file.fieldname === 'video') {
        cb(null, adsVideoDir);
      } else if (file.fieldname === 'thumbnail') {
        cb(null, adsThumbnailDir);
      } else {
        cb(null, uploadsSubdir()); // FILE-007: absolute uploads folder
      }
    },
    filename: (req, file, cb) => {
      const timestamp = Date.now();
      const cleanName = file.originalname.split('.')[0].replace(/[^a-zA-Z0-9]/g, '_');
      const ext = path.extname(file.originalname);
      
      if (file.fieldname === 'video') {
        cb(null, `ad-video-${timestamp}_${cleanName}${ext}`);
      } else if (file.fieldname === 'thumbnail') {
        cb(null, `ad-thumbnail-${timestamp}_${cleanName}${ext}`);
      } else {
        cb(null, `ad-file-${timestamp}_${cleanName}${ext}`);
      }
    }
  }),
  fileFilter: (req, file, cb) => {
    if (file.fieldname === 'video') {
      // Allow video files
      const allowedTypes = /mp4|webm|ogg|mov|avi|mkv/;
      const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
      const mimetype = file.mimetype.startsWith('video/');
      
      if (mimetype && extname) {
        return cb(null, true);
      } else {
        cb(new Error('Only video files are allowed for video field'));
      }
    } else if (file.fieldname === 'thumbnail') {
      // Allow image files for thumbnails
      const allowedTypes = /jpeg|jpg|png|gif|webp/;
      const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
      const mimetype = file.mimetype.startsWith('image/');
      
      if (mimetype && extname) {
        return cb(null, true);
      } else {
        cb(new Error('Only image files are allowed for thumbnail field'));
      }
    } else {
      cb(null, true);
    }
  },
  limits: { 
    fileSize: 100 * 1024 * 1024, // 100MB for videos
    files: 2 // video + thumbnail
  }
});

// Error handler for multer
const handleUploadError = (err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        success: false,
        message: 'File too large. Maximum size is 100MB.' // FILE-008: the 5MB thumbnail limit was never enforced
      });
    }
    return res.status(400).json({
      success: false,
      message: err.message
    });
  } else if (err) {
    return res.status(400).json({
      success: false,
      message: err.message
    });
  }
  next();
};

// Public routes (for frontend display)
router.get('/active', getActiveAdvertisements);
router.patch('/:id/views', adEventLimiter, incrementAdViews);
// HEAD/GET probes (e.g. media stack) must not 404; counting stays PATCH-only to avoid double counts
router.head('/:id/views', (req, res) => res.status(204).end());
router.get('/:id/views', (req, res) => res.status(204).end());
router.patch('/:id/clicks', adEventLimiter, incrementAdClicks);
router.head('/:id/clicks', (req, res) => res.status(204).end());
router.get('/:id/clicks', (req, res) => res.status(204).end());

// Admin routes
router.get('/', authenticate, requirePermission('catalog.manage'), getAdvertisements);
router.get('/:id', authenticate, requirePermission('catalog.manage'), getAdvertisement);

router.post(
  '/',
  authenticate,
  requirePermission('catalog.manage'),
  (req, res, next) => {
    upload.fields([
      { name: 'video', maxCount: 1 },
      { name: 'thumbnail', maxCount: 1 }
    ])(req, res, (err) => {
      if (err) {
        console.error('Multer error:', err);
        return handleUploadError(err, req, res, next);
      }
      guardUploads({ videoFields: ['video'] })(req, res, next); // SEC-016: real video / image content only
    });
  },
  auditAction('advertisement.create', { entity: 'Advertisement', idParam: 'id' }), createAdvertisement
);

router.put(
  '/:id',
  authenticate,
  requirePermission('catalog.manage'),
  (req, res, next) => {
    upload.fields([
      { name: 'video', maxCount: 1 },
      { name: 'thumbnail', maxCount: 1 }
    ])(req, res, (err) => {
      if (err) {
        console.error('Multer error:', err);
        return handleUploadError(err, req, res, next);
      }
      guardUploads({ videoFields: ['video'] })(req, res, next); // SEC-016: real video / image content only
    });
  },
  auditAction('advertisement.update', { entity: 'Advertisement', idParam: 'id' }), updateAdvertisement
);

router.delete('/:id', authenticate, requirePermission('catalog.manage'), auditAction('advertisement.delete', { entity: 'Advertisement', idParam: 'id' }), deleteAdvertisement);
router.patch('/:id/status', authenticate, requirePermission('catalog.manage'), auditAction('advertisement.status', { entity: 'Advertisement', idParam: 'id' }), updateAdvertisementStatus);

export default router;