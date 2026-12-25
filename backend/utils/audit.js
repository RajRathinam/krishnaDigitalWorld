/**
 * TECH-005: audit trail of critical admin actions.
 *  recordAudit(req, { action, entity, entityId, before, after, details })   write one row (never throws, never blocks the request)
 *  auditAction(action, { entity, idParam })                                  route middleware: records the action when the response is a success
 * A controller can add exact old / new values: res.locals.audit = { entityId, before, after } - the middleware merges them in.
 * Sensitive fields are redacted (utils/logger.js redact), OTPs / passwords / tokens never reach the table.
 */
import { AuditLog } from '../models/index.js';
import { redact, logger } from './logger.js';

let warnedMissing = false;
const tableMissing = (e) => /ER_NO_SUCH_TABLE|doesn't exist/i.test(String((e && (e.original?.code || e.message)) || ''));
const clip = (v) => { const s = JSON.stringify(v); return s && s.length > 4000 ? { truncated: true, preview: s.slice(0, 4000) } : v; };

export const recordAudit = async (req, { action, entity = null, entityId = null, before, after, details, statusCode } = {}) => {
  const row = {
    actorId: req?.user?.id ?? null,
    actorRole: req?.user?.role ?? null,
    action,
    entity,
    entityId: entityId === null || entityId === undefined ? null : String(entityId).slice(0, 64),
    details: clip(redact({ ...(before !== undefined ? { before } : {}), ...(after !== undefined ? { after } : {}), ...(details || {}) })),
    statusCode: statusCode ?? null,
    ip: req?.ip ? String(req.ip).slice(0, 64) : null,
    requestId: req?.id ? String(req.id).slice(0, 64) : null,
  };
  logger.info('audit', { action, entity, entityId: row.entityId, actorId: row.actorId, actorRole: row.actorRole }); // also in the log stream
  try {
    await AuditLog.create(row);
    return true;
  } catch (error) {
    if (tableMissing(error)) { if (!warnedMissing) { warnedMissing = true; logger.warn('audit_logs table does not exist yet - restart the server so sequelize.sync() creates it'); } }
    else logger.error('audit write failed', { err: error, action });
    return false;
  }
};

/** a controller hands exact old / new values to the audit middleware (harmless when the response object has no locals, e.g. in unit tests) */
export const setAuditDetails = (res, details) => { if (res && res.locals) res.locals.audit = details; };

export const auditAction = (action, { entity = null, idParam = 'id' } = {}) => {
  const middleware = (req, res, next) => {
  res.on('finish', () => {
    if (res.statusCode >= 400) return;
    const extra = res.locals?.audit || {};
    recordAudit(req, {
      action, entity,
      entityId: extra.entityId ?? req.params?.[idParam] ?? null,
      before: extra.before, after: extra.after,
      details: { request: { method: req.method, path: String(req.originalUrl).split('?')[0], params: req.params, body: req.body && typeof req.body === 'object' ? req.body : undefined, hardDelete: req.query?.hardDelete === 'true' || undefined }, ...(extra.details || {}) },
      statusCode: res.statusCode,
    });
  });
  next();
  };
  middleware.auditedAction = action; // lets tests list which routes are audited
  return middleware;
};
