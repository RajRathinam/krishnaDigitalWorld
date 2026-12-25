import { auditAction } from '../utils/audit.js'; // TECH-005
// routes/heroSliderRoutes.js
import express from 'express';
import multer from 'multer';
import path from 'path';
import {
    createHeroSlider,
    getAllHeroSliders,
    updateHeroSlider,
    deleteHeroSlider
} from '../controllers/heroSliderController.js';
import { authenticate } from '../middleware/auth.js';
import { requirePermission } from '../middleware/permissions.js'; // SEC-017
import { guardUploads } from '../utils/imageGuard.js'; // SEC-016
import { IMAGE_MAX_BYTES } from '../config/uploadLimits.js'; // FILE-008
import { uploadsSubdir } from '../config/uploadPaths.js'; // FILE-007

const router = express.Router();

// Configure Multer for Hero Slider images
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, uploadsSubdir('hero')); // FILE-007: absolute, not relative to the start directory
    },
    filename: (req, file, cb) => {
        cb(null, `hero-${Date.now()}${path.extname(file.originalname)}`);
    }
});

const upload = multer({
    storage,
    limits: { fileSize: IMAGE_MAX_BYTES }, // FILE-008: was 100MB with a "10MB" comment
    fileFilter: (req, file, cb) => {
        const filetypes = /jpeg|jpg|png|webp/;
        const mimetype = filetypes.test(file.mimetype);
        const extname = filetypes.test(path.extname(file.originalname).toLowerCase());
        if (mimetype && extname) {
            return cb(null, true);
        }
        cb(new Error('Only images are allowed'));
    }
});

uploadsSubdir('hero'); // FILE-007: creates uploads/hero when missing

// Public route to get all slides
router.get('/', getAllHeroSliders);

// Admin routes
router.post('/', authenticate, requirePermission('catalog.manage'), upload.single('image'), guardUploads(), auditAction('hero.create', { entity: 'HeroSlider', idParam: 'id' }), createHeroSlider);
router.put('/:id', authenticate, requirePermission('catalog.manage'), upload.single('image'), guardUploads(), auditAction('hero.update', { entity: 'HeroSlider', idParam: 'id' }), updateHeroSlider);
router.delete('/:id', authenticate, requirePermission('catalog.manage'), auditAction('hero.delete', { entity: 'HeroSlider', idParam: 'id' }), deleteHeroSlider);

export default router;
