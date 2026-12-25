import express from 'express';
import { authenticate, requireAdmin } from '../middleware/auth.js';
import { getAuditLogs } from '../controllers/auditController.js';

const router = express.Router();
// TECH-005: the audit trail is for admins only (subadmins cannot read, or erase, the record of their own actions)
router.get('/', authenticate, requireAdmin, getAuditLogs);

export default router;
