/**
 * TECH-005: one place where unexpected errors go.
 * reportError(err, context) always writes a structured log line with the redacted stack and the request id. When SENTRY_DSN is set AND the
 * @sentry/node package is installed (npm install @sentry/node) the error is also sent to Sentry - the package is optional on purpose so the
 * backend has no new dependency until you decide to use Sentry. Without either, nothing breaks.
 */
import { logger } from './logger.js';

let sentry = null;
let sentryTried = false;
const getSentry = async () => {
  if (sentryTried) return sentry;
  sentryTried = true;
  if (!process.env.SENTRY_DSN) return null;
  try {
    const mod = await import('@sentry/node');
    mod.init({ dsn: process.env.SENTRY_DSN, environment: process.env.NODE_ENV, tracesSampleRate: 0 });
    sentry = mod;
    logger.info('error tracking: Sentry enabled');
  } catch {
    logger.warn('SENTRY_DSN is set but the @sentry/node package is not installed: errors are only logged');
  }
  return sentry;
};

export const reportError = async (error, context = {}) => {
  logger.error('unexpected error', { err: error, ...context });
  try {
    const s = await getSentry();
    if (s) s.captureException(error, { extra: context });
  } catch { /* reporting must never throw */ }
};

export const installProcessHandlers = () => {
  process.on('unhandledRejection', (reason) => { reportError(reason instanceof Error ? reason : new Error(String(reason)), { source: 'unhandledRejection' }); });
  process.on('uncaughtException', (error) => {
    reportError(error, { source: 'uncaughtException' }).finally(() => setTimeout(() => process.exit(1), 500).unref());
  });
};
