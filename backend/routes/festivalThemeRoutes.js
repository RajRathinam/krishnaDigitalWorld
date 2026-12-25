import express from 'express';
import { auditAction } from '../utils/audit.js';
import { authenticate, requireAdminOrSubadmin } from '../middleware/auth.js';
import { requirePermission } from '../middleware/permissions.js';
import { uploadSound } from '../middleware/upload.js';
import {
  getActiveFestivalTheme, listFestivalThemes, updateFestivalTheme, resetFestivalTheme, uploadFestivalLottie, deleteFestivalLottie, uploadFestivalSound,
} from '../controllers/festivalThemeController.js';

/** GET /api/festival-theme : the theme the mobile app shows today (public, no login) */
export const publicFestivalRouter = express.Router();
publicFestivalRouter.get('/', getActiveFestivalTheme);

/** /api/admin/festival-themes : admin > Festival Themes (catalog.manage, like hero slider and advertisements) */
export const adminFestivalRouter = express.Router();
adminFestivalRouter.use(authenticate, requireAdminOrSubadmin, requirePermission('catalog.manage'));
adminFestivalRouter.get('/', listFestivalThemes);
adminFestivalRouter.post('/lottie', uploadFestivalLottie);
adminFestivalRouter.delete('/lottie', deleteFestivalLottie);
adminFestivalRouter.post('/sound', uploadSound, uploadFestivalSound);
adminFestivalRouter.put('/:id', auditAction('festival_theme.update', { entity: 'FestivalTheme', idParam: 'id' }), updateFestivalTheme);
adminFestivalRouter.post('/:id/reset', auditAction('festival_theme.reset', { entity: 'FestivalTheme', idParam: 'id' }), resetFestivalTheme);
