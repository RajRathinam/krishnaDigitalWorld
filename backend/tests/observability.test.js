import './setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import express from 'express';

const L = await import('../utils/logger.js');
const { AuditLog, sequelize } = await import('../models/index.js');
test.after(async () => { await sequelize.close().catch(() => {}); });

const capture = (fn) => { const lines = []; L._setSink((l) => lines.push(l)); try { return { result: fn(), lines }; } finally { /* sink is reset by the next capture */ } };
const serve = (app) => new Promise((r) => { const s = http.createServer(app).listen(0, () => r(s)); });

// ---------------------------------------------------------------- logger
test('logger: JSON lines, secrets and personal data are redacted', () => {
  process.env.LOG_FORMAT = 'json';
  const { lines } = capture(() => L.logger.info('🚀 login for ravi@example.com phone 9876543210 with eyJhbGciOiJIUzI1NiJ9.eyJ1c2VySWQiOjV9.abc123def456 Bearer abcdef123456789', { password: 'p', nested: { otp: '123456', authorization: 'Bearer x', name: 'Ravi' }, list: [{ token: 't' }] }));
  const rec = JSON.parse(lines[0]);
  assert.equal(rec.level, 'info');
  assert.doesNotMatch(lines[0], /ravi@example\.com|9876543210|eyJhbGci|abcdef123456789/);
  assert.match(rec.msg, /r\*\*\*@e\*\*\*/); assert.match(rec.msg, /98\*{6}10/); assert.match(rec.msg, /\[jwt\]/);
  assert.equal(rec.password, '[redacted]'); assert.equal(rec.nested.otp, '[redacted]'); assert.equal(rec.nested.authorization, '[redacted]'); assert.equal(rec.nested.name, 'Ravi'); assert.equal(rec.list[0].token, '[redacted]');
  assert.doesNotMatch(rec.msg, /🚀/);
});

test('logger: level threshold, errors with redacted stack, circular objects', () => {
  process.env.LOG_FORMAT = 'json'; process.env.LOG_LEVEL = 'warn';
  const { lines } = capture(() => { L.logger.info('hidden'); L.logger.warn('shown'); const a = {}; a.self = a; L.logger.error('boom', { err: new Error('failed for 9876543210'), a }); });
  delete process.env.LOG_LEVEL;
  assert.equal(lines.length, 2);
  const e = JSON.parse(lines[1]); assert.equal(e.err.name, 'Error'); assert.doesNotMatch(e.err.message, /9876543210/); assert.match(e.err.stack, /observability\.test/); assert.equal(e.a.self, '[circular]');
});

test('logger: pretty format for development', () => {
  process.env.LOG_FORMAT = 'pretty';
  const { lines } = capture(() => L.logger.info('hello', { a: 1 }));
  assert.match(lines[0], /^\d\d:\d\d:\d\d INFO  hello \{ a: 1 \}$/);
  process.env.LOG_FORMAT = 'json';
});

test('console bridge: existing console.log / error calls become structured lines', () => {
  process.env.LOG_FORMAT = 'json';
  const saved = { log: console.log, error: console.error, warn: console.warn, info: console.info };
  const { lines } = capture(() => { L.installConsoleBridge(); console.log('order %s created for', 'ORD1', { phone: '9876543210' }); console.error('✅ failed:', new Error('x')); });
  Object.assign(console, saved); delete console.__bridged;
  assert.equal(lines.length, 2);
  const a = JSON.parse(lines[0]); assert.equal(a.level, 'info'); assert.match(a.msg, /order ORD1 created/); assert.doesNotMatch(lines[0], /9876543210/);
  const b = JSON.parse(lines[1]); assert.equal(b.level, 'error'); assert.equal(b.err.name, 'Error');
});

// ---------------------------------------------------------------- request id + access log
test('requestLogger: request id header, safe incoming ids only, redacted URL, health checks not logged, id on lines written inside the request', async () => {
  process.env.LOG_FORMAT = 'json';
  const { requestLogger } = await import('../middleware/requestLogger.js');
  const lines = []; L._setSink((l) => lines.push(JSON.parse(l)));
  const app = express(); app.use(requestLogger);
  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.get('/work', (req, res) => { L.logger.info('inside the handler'); res.json({ id: req.id }); });
  app.get('/boom', (req, res) => res.status(500).json({ x: 1 }));
  const s = await serve(app);
  try {
    const get = (p, headers = {}) => fetch(`http://127.0.0.1:${s.address().port}${p}`, { headers });
    const r1 = await get('/work?token=SECRETVALUE&page=2'); const id1 = r1.headers.get('x-request-id'); await r1.json();
    assert.match(id1, /^[0-9a-f-]{36}$/);
    const r2 = await get('/work', { 'x-request-id': 'proxy-id-12345' }); assert.equal(r2.headers.get('x-request-id'), 'proxy-id-12345'); await r2.json();
    const r3 = await get('/work', { 'x-request-id': '<script>bad id</script>' }); assert.notEqual(r3.headers.get('x-request-id'), '<script>bad id</script>'); await r3.json();
    await (await get('/api/health')).json(); await (await get('/boom')).json();
    await new Promise((r) => setTimeout(r, 30));
    const access = lines.filter((l) => l.msg === 'request');
    assert.ok(access.some((l) => l.path === '/work?token=[redacted]&page=2' && l.status === 200 && l.requestId === id1 && typeof l.ms === 'number'));
    assert.equal(lines.find((l) => l.msg === 'inside the handler').requestId, id1, 'lines written inside a request carry its id');
    assert.ok(!access.some((l) => l.path === '/api/health'), 'health checks are not logged');
    assert.equal(access.find((l) => l.path === '/boom').level, 'error');
    assert.doesNotMatch(JSON.stringify(lines), /SECRETVALUE/);
  } finally { s.close(); }
});

// ---------------------------------------------------------------- audit trail
test('audit: rows are written with actor, action, redacted details; failures never throw', async () => {
  const A = await import('../utils/audit.js');
  const rows = []; AuditLog.create = async (r) => { rows.push(r); return r; };
  L._setSink(() => {});
  await A.recordAudit({ user: { id: 3, role: 'admin' }, ip: '1.2.3.4', id: 'req-1' }, { action: 'user.update', entity: 'User', entityId: 9, before: { role: 'customer' }, after: { role: 'subadmin', password: 'x', phone: '9876543210' } });
  assert.equal(rows[0].actorId, 3); assert.equal(rows[0].actorRole, 'admin'); assert.equal(rows[0].action, 'user.update'); assert.equal(rows[0].entityId, '9'); assert.equal(rows[0].requestId, 'req-1'); assert.equal(rows[0].ip, '1.2.3.4');
  assert.equal(rows[0].details.before.role, 'customer'); assert.equal(rows[0].details.after.password, '[redacted]'); assert.doesNotMatch(JSON.stringify(rows[0].details), /9876543210/);
  AuditLog.create = async () => { const e = new Error("Table 'x.audit_logs' doesn't exist"); e.original = { code: 'ER_NO_SUCH_TABLE' }; throw e; };
  assert.equal(await A.recordAudit({ user: { id: 1 } }, { action: 'a' }), false, 'a missing table does not break the request');
  AuditLog.create = async () => { throw new Error('db down'); };
  assert.equal(await A.recordAudit({ user: { id: 1 } }, { action: 'a' }), false);
  AuditLog.create = async (r) => { rows.push(r); return r; };
  await A.recordAudit({}, { action: 'big', details: Object.fromEntries(Array.from({ length: 30 }, (_, i) => ['k' + i, 'x'.repeat(500)])) }); assert.equal(rows.at(-1).details.truncated, true, 'very large details are cut to a preview');
  await A.recordAudit({}, { action: 'long', details: { blob: 'x'.repeat(10000) } }); assert.ok(JSON.stringify(rows.at(-1).details).length < 2200, 'a single long value is cut by the redactor');
});

test('auditAction middleware: records successful actions only, merges exact before/after from the controller', async () => {
  const { auditAction } = await import('../utils/audit.js');
  const rows = []; AuditLog.create = async (r) => { rows.push(r); return r; }; L._setSink(() => {});
  const app = express(); app.use(express.json());
  app.use((req, res, next) => { req.user = { id: 4, role: 'subadmin' }; next(); });
  app.put('/orders/:id/status', auditAction('order.status', { entity: 'Order' }), (req, res) => { res.locals.audit = { before: { orderStatus: 'pending' }, after: { orderStatus: 'processing' } }; res.json({ ok: true }); });
  app.delete('/things/:id', auditAction('thing.delete', { entity: 'Thing' }), (req, res) => res.status(403).json({ no: true }));
  const s = await serve(app);
  try {
    const base = `http://127.0.0.1:${s.address().port}`;
    await fetch(base + '/orders/17/status', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: 'processing', otp: '123456' }) });
    await fetch(base + '/things/5?hardDelete=true', { method: 'DELETE' });
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(rows.length, 1, 'the refused (403) delete is not recorded as an action');
    assert.equal(rows[0].action, 'order.status'); assert.equal(rows[0].entityId, '17'); assert.equal(rows[0].actorId, 4); assert.equal(rows[0].statusCode, 200);
    assert.equal(rows[0].details.before.orderStatus, 'pending'); assert.equal(rows[0].details.after.orderStatus, 'processing');
    assert.equal(rows[0].details.request.body.otp, '[redacted]');
  } finally { s.close(); }
});

test('audit wiring: every critical admin write route is audited', async () => {
  const want = { adminRoutes: ['PUT /users/:id', 'PUT /users/:id/status', 'DELETE /users/:id', 'POST /broadcast-coupon'], adminOrderRoutes: ['PUT /:id/status', 'PUT /:id/payment'], paymentRoutes: ['POST /refund/:orderId'],
    couponRoutes: ['POST /admin', 'PUT /admin/:id', 'DELETE /admin/:id', 'POST /admin/users/:userId/assign-coupon'], productRoutes: ['POST /', 'PUT /:id', 'DELETE /:id', 'PUT /:id/stock'], giftRoutes: ['DELETE /:id', 'PUT /claims/:id'] };
  for (const [name, routes] of Object.entries(want)) {
    const router = (await import(`../routes/${name}.js`)).default;
    for (const key of routes) {
      const [method, p] = key.split(' ');
      const layer = router.stack.find((l) => l.route && l.route.path === p && l.route.methods[method.toLowerCase()]);
      assert.ok(layer, `${name} ${key} exists`);
      assert.ok(layer.route.stack.some((s) => s.handle.auditedAction), `${name} ${key} is not audited`);
    }
  }
  const settings = (await import('../routes/settingsRoutes.js')).adminSettingsRouter;
  for (const [m, p] of [['put', '/shop-info'], ['put', '/online-gifts'], ['put', '/add-to-cart'], ['post', '/subadmins'], ['delete', '/subadmins/:id']]) assert.ok(settings.stack.find((l) => l.route && l.route.path === p && l.route.methods[m]).route.stack.some((s) => s.handle.auditedAction), `settings ${m} ${p}`);
});

test('audit trail endpoint is admin-only', async () => {
  const router = (await import('../routes/auditRoutes.js')).default;
  const layer = router.stack.find((l) => l.route && l.route.path === '/');
  assert.ok(layer.route.stack.some((s) => s.handle.name === 'requireAdmin'));
});

// ---------------------------------------------------------------- error reporting
test('errorReporter: logs unexpected errors with context, never throws, works without Sentry', async () => {
  const { reportError } = await import('../utils/errorReporter.js');
  process.env.LOG_FORMAT = 'json'; const lines = []; L._setSink((l) => lines.push(JSON.parse(l)));
  await reportError(new Error('payment crashed for 9876543210'), { method: 'POST', path: '/api/orders' });
  assert.equal(lines[0].level, 'error'); assert.equal(lines[0].path, '/api/orders'); assert.doesNotMatch(JSON.stringify(lines[0]), /9876543210/); assert.ok(lines[0].err.stack);
  await assert.doesNotReject(() => reportError(null)); await assert.doesNotReject(() => reportError('just a string'));
});

test('server.js: structured logger first, request logger, process handlers, readiness and audit routes are wired', async () => {
  const fs = await import('fs'); const path = await import('path');
  const src = fs.readFileSync(path.resolve(import.meta.dirname, '../server.js'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(src.indexOf("import './utils/loggerBoot.js'") < src.indexOf("import express from 'express'"), 'the logger is installed before anything else runs');
  assert.match(src, /app\.use\(requestLogger\)/); assert.match(src, /installProcessHandlers\(\)/); assert.match(src, /app\.get\('\/api\/ready'/); assert.match(src, /app\.use\('\/api\/admin\/audit-logs'/); assert.match(src, /reportError\(err,/);
});
