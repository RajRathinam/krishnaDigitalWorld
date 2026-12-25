/**
 * TECH-005: request id + one access-log line per request.
 * The id is taken from X-Request-Id when the proxy sends a sane one, otherwise generated, returned in the X-Request-Id response header
 * and attached to every log line written while the request is being handled (see utils/logger.js).
 */
import crypto from 'crypto';
import { runWithRequestContext, logger, redactText } from '../utils/logger.js';

const SENSITIVE_QUERY = /([?&](?:token|access_token|refresh_token|otp|password|secret|key|code|signature|auth)[^=&]*=)[^&]*/gi;
export const redactUrl = (url) => redactText(String(url).replace(SENSITIVE_QUERY, '$1[redacted]'));

const SAFE_ID = /^[A-Za-z0-9._-]{8,64}$/;

export const requestLogger = (req, res, next) => {
  const incoming = req.headers['x-request-id'];
  const requestId = typeof incoming === 'string' && SAFE_ID.test(incoming) ? incoming : crypto.randomUUID();
  req.id = requestId;
  res.setHeader('X-Request-Id', requestId);
  const start = process.hrtime.bigint();
  runWithRequestContext({ requestId }, () => {
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - start) / 1e6;
      const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
      if (req.originalUrl === '/api/health' && res.statusCode < 400) return; // monitors poll this every few seconds
      runWithRequestContext({ requestId }, () => logger[level]('request', {
        method: req.method, path: redactUrl(req.originalUrl), status: res.statusCode, ms: Math.round(ms), ip: req.ip,
        ...(req.user ? { userId: req.user.id, role: req.user.role } : {}),
      }));
    });
    next();
  });
};
