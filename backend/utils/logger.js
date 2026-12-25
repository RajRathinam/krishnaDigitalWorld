/**
 * TECH-005: structured logging without extra dependencies.
 *
 *  - one JSON object per line in production (time, level, msg, requestId, ...), a short readable line in development
 *    (LOG_FORMAT=json|pretty overrides, LOG_LEVEL=debug|info|warn|error, default info)
 *  - redaction: values under keys like password / token / authorization / cookie / otp / secret are replaced, and inside text
 *    JWTs, "Bearer ..." values, e-mail addresses and 10-digit mobile numbers are masked, so logs can be shared without leaking customers
 *  - every line carries the request id of the request that caused it (AsyncLocalStorage), so one failing order can be followed through the log
 *  - installConsoleBridge() sends the application's existing console.log / info / warn / error calls through the same pipeline
 */
import { AsyncLocalStorage } from 'async_hooks';
import { format, inspect } from 'util';

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const requestContext = new AsyncLocalStorage();
export const runWithRequestContext = (ctx, fn) => requestContext.run(ctx, fn);
export const getRequestContext = () => requestContext.getStore() || {};

const SENSITIVE_KEY = /pass(word)?|token|authorization|cookie|otp|secret|signature|api[-_]?key|pin$|cvv|card/i;
const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/g;
const BEARER = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi;
const EMAIL = /\b([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9-])[A-Za-z0-9.-]*\.[A-Za-z]{2,}\b/g;
const PHONE = /(?<![\d.])(?:\+?91[\s-]?)?([6-9]\d)\d{6}(\d{2})(?![\d.])/g;

/** mask personal data / credentials inside free text */
export const redactText = (s) => String(s)
  .replace(JWT, '[jwt]')
  .replace(BEARER, '$1 [redacted]')
  .replace(EMAIL, '$1***@$2***')
  .replace(PHONE, '$1******$2');

/** copy of a value with sensitive keys replaced and strings masked (depth and size limited) */
export const redact = (value, depth = 0, seen = new WeakSet()) => {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return redactText(value.length > 2000 ? value.slice(0, 2000) + '…' : value);
  if (typeof value !== 'object') return value;
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) return { name: value.name, message: redactText(value.message), stack: redactText(String(value.stack || '').split('\n').slice(0, 12).join('\n')), ...(value.code ? { code: value.code } : {}) };
  if (seen.has(value)) return '[circular]';
  if (depth >= 5) return '[object]';
  seen.add(value);
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => redact(v, depth + 1, seen));
  const out = {};
  for (const [k, v] of Object.entries(value).slice(0, 60)) out[k] = SENSITIVE_KEY.test(k) ? '[redacted]' : redact(v, depth + 1, seen);
  return out;
};

const stripEmoji = (s) => s.replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '').replace(/^[\s=#*-]+$/gm, '').replace(/\s{2,}/g, ' ').trim();

const config = () => ({
  level: LEVELS[String(process.env.LOG_LEVEL || '').toLowerCase()] || LEVELS.info,
  json: (process.env.LOG_FORMAT || (process.env.NODE_ENV === 'production' ? 'json' : 'pretty')) === 'json',
});

let sink = (line, level) => (level === 'error' || level === 'warn' ? process.stderr : process.stdout).write(line + '\n');
export const _setSink = (fn) => { sink = fn; }; // tests

export const write = (level, msg, fields = {}) => {
  const cfg = config();
  if ((LEVELS[level] || 20) < cfg.level) return;
  const ctx = getRequestContext();
  const record = { time: new Date().toISOString(), level, msg: stripEmoji(redactText(msg)), ...(ctx.requestId ? { requestId: ctx.requestId } : {}), ...redact(fields) };
  if (!record.msg) return;
  if (cfg.json) return sink(JSON.stringify(record), level);
  const { time, level: l, msg: m, requestId, ...rest } = record;
  const extra = Object.keys(rest).length ? ' ' + inspect(rest, { breakLength: Infinity, depth: 3 }) : '';
  sink(`${time.slice(11, 19)} ${l.toUpperCase().padEnd(5)}${requestId ? ` [${String(requestId).slice(0, 8)}]` : ''} ${m}${extra}`, level);
};

export const logger = {
  debug: (msg, fields) => write('debug', msg, fields),
  info: (msg, fields) => write('info', msg, fields),
  warn: (msg, fields) => write('warn', msg, fields),
  error: (msg, fields) => write('error', msg, fields),
};

/** console.* -> logger. Errors passed as arguments become an `err` field with the (redacted) stack. */
export const installConsoleBridge = () => {
  if (console.__bridged) return;
  const map = { log: 'info', info: 'info', debug: 'debug', warn: 'warn', error: 'error' };
  for (const [method, level] of Object.entries(map)) {
    console[method] = (...args) => {
      const errs = args.filter((a) => a instanceof Error);
      const rest = args.filter((a) => !(a instanceof Error));
      const text = rest.length ? format(...rest.map((a) => (typeof a === 'string' ? a : inspect(a, { depth: 3, breakLength: Infinity })))) : (errs[0] ? errs[0].message : '');
      write(level, text, errs.length ? { err: errs[0] } : {});
    };
  }
  console.__bridged = true;
};
