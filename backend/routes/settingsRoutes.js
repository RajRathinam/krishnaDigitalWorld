import { auditAction } from '../utils/audit.js'; // TECH-005
import express from 'express';
import { requirePermission } from '../middleware/permissions.js'; // SEC-017
import {
  createSubadmin,
  getSubadmins,
  updateSubadmin,
  deleteSubadmin,
  getShopInfo,
  updateShopInfo,
  updateOnlineGiftsSetting,
  updateAddToCartSetting,
  getShopInfoPublic
} from '../controllers/settingsController.js';
import { authenticate, requireAdmin } from '../middleware/auth.js';

/**
 * Public shop banner (GET /api/shop-info only).
 * Do not mount a blanket router.use(authenticate) at /api — it catches /api/auth/* etc.
 */
export const publicShopRouter = express.Router();
publicShopRouter.get('/shop-info', getShopInfoPublic);

/**
 * Admin / subadmin settings (GET/PUT /api/admin/settings/shop-info, subadmins CRUD).
 * Each protected route lists authenticate explicitly — no catch-all middleware.
 */
export const adminSettingsRouter = express.Router();
// SEC-017: any logged-in user (a customer too) could read the ADMIN shop settings here; now staff only (read-only for subadmins)
adminSettingsRouter.get('/shop-info', authenticate, requirePermission('dashboard.view'), getShopInfo);
adminSettingsRouter.put('/shop-info', authenticate, requireAdmin, auditAction('settings.shop_info', { entity: 'ShopInfo', idParam: 'id' }), updateShopInfo);
adminSettingsRouter.put('/online-gifts', authenticate, requireAdmin, auditAction('settings.online_gifts', { entity: 'ShopInfo', idParam: 'id' }), updateOnlineGiftsSetting);
adminSettingsRouter.put('/add-to-cart', authenticate, requireAdmin, auditAction('settings.add_to_cart', { entity: 'ShopInfo', idParam: 'id' }), updateAddToCartSetting);
adminSettingsRouter.post('/subadmins', authenticate, requireAdmin, auditAction('subadmin.create', { entity: 'User', idParam: 'id' }), createSubadmin);
adminSettingsRouter.get('/subadmins', authenticate, requireAdmin, getSubadmins);
adminSettingsRouter.put('/subadmins/:id', authenticate, requireAdmin, auditAction('subadmin.update', { entity: 'User', idParam: 'id' }), updateSubadmin);
adminSettingsRouter.delete('/subadmins/:id', authenticate, requireAdmin, auditAction('subadmin.delete', { entity: 'User', idParam: 'id' }), deleteSubadmin);
