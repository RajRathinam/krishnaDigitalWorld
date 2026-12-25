import { AuditLog, Sequelize } from '../models/index.js';
import { getAdminPagination } from '../utils/pagination.js';

/**
 * @desc    Audit trail of critical admin actions (newest first)
 * @route   GET /api/admin/audit-logs?actorId=&action=&entity=&entityId=&from=&to=&page=&limit=
 * @access  Admin only
 */
export const getAuditLogs = async (req, res) => {
  try {
    const { page, limit, offset } = getAdminPagination(req.query, 50);
    const where = {};
    const str = (v, n = 80) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);
    if (str(req.query.action)) where.action = { [Sequelize.Op.like]: `${str(req.query.action).replace(/[\\%_]/g, (c) => '\\' + c)}%` };
    if (str(req.query.entity, 60)) where.entity = str(req.query.entity, 60);
    if (str(req.query.entityId, 64)) where.entityId = str(req.query.entityId, 64);
    if (Number.isInteger(Number(req.query.actorId)) && req.query.actorId !== '') where.actorId = Number(req.query.actorId);
    const range = {};
    if (req.query.from && !Number.isNaN(Date.parse(req.query.from))) range[Sequelize.Op.gte] = new Date(req.query.from);
    if (req.query.to && !Number.isNaN(Date.parse(req.query.to))) range[Sequelize.Op.lte] = new Date(req.query.to);
    if (Reflect.ownKeys(range).length) where.created_at = range;

    const { count, rows } = await AuditLog.findAndCountAll({ where, order: [['id', 'DESC']], limit, offset });
    res.status(200).json({
      success: true,
      data: { logs: rows, pagination: { currentPage: page, totalPages: Math.max(1, Math.ceil(count / limit)), totalItems: count, itemsPerPage: limit } }
    });
  } catch (error) {
    console.error('Get audit logs error:', error);
    res.status(500).json({ success: false, message: 'Server error while fetching the audit trail' });
  }
};
