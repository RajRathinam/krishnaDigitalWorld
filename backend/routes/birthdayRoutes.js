import express from 'express';
import { auditAction } from '../utils/audit.js'; // TECH-005
import { 
  getTodayBirthdays,
  sendBirthdayWish,
  sendBirthdayOffer
} from '../controllers/birthdayController.js';
import { authenticate } from '../middleware/auth.js';
import { requirePermission } from '../middleware/permissions.js'; // SEC-017

const router = express.Router();

// Public routes (with authentication)
router.get('/today', authenticate, requirePermission('birthdays.manage'), getTodayBirthdays);
router.post('/:userId/wish', authenticate, requirePermission('birthdays.manage'), auditAction('birthday.wish', { entity: 'User', idParam: 'userId' }), sendBirthdayWish);
router.post('/:userId/offer', authenticate, requirePermission('birthdays.manage'), auditAction('birthday.offer', { entity: 'User', idParam: 'userId' }), sendBirthdayOffer);

export default router;