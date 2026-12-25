import './setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';
import { createRequire } from 'module';
import express from 'express';
import cookieParser from 'cookie-parser';

const require = createRequire(import.meta.url);
const sharp = require('sharp');
const jsonwebtoken = require('jsonwebtoken');
const { sequelize, User, Order, TokenRevocation } = await import('../models/index.js');
const J = await import('../utils/jwt.js');
const A = await import('../middleware/auth.js');
const AC = await import('../controllers/authController.js');

const serve = (app) => new Promise((r) => { const s = http.createServer(app).listen(0, () => r(s)); });
const call = async (s, p, { method = 'GET', token, body } = {}) => {
  const r = await fetch(`http://127.0.0.1:${s.address().port}${p}`, { method, headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const mkRes = () => ({ statusCode: 200, locals: {}, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } });

test.after(async () => { await sequelize.close().catch(() => {}); });

// ---------------------------------------------------------------- SEC-010 / SEC-011 / SEC-012 authentication
test('authentication: token only from the Bearer header or cookie; logout revokes just that token; revoke-all', async () => {
  const rows = [];
  TokenRevocation.create = async (v) => { rows.push(v); return v; };
  TokenRevocation.findOne = async ({ where }) => {
    const sym = Object.getOwnPropertySymbols(where).find((s) => String(s) === 'Symbol(or)');
    return rows.find((r) => r.userId === where.userId && where[sym].some((o) => (o.jti !== undefined && r.jti === o.jti) || (o.revokeBefore !== undefined && r.revokeBefore != null && r.revokeBefore >= o.revokeBefore[Object.getOwnPropertySymbols(o.revokeBefore)[0]]))) || null;
  };
  const user = { id: 5, phone: '9', slug: 'a', role: 'customer', isVerified: true, isActive: true };
  User.findByPk = async (id) => (id === 5 ? user : null);
  const app = express(); app.use(express.json()); app.use(cookieParser());
  app.all('/me', A.authenticate, (req, res) => res.json({ id: req.user.id }));
  app.post('/logout', A.authenticate, AC.logout);
  const s = await serve(app);
  try {
    const phone = J.generateToken(user), web = J.generateToken(user);
    assert.equal((await call(s, '/me', { token: phone })).status, 200);
    assert.equal((await call(s, `/me?token=${phone}`)).status, 401, 'query-string token must be refused');
    assert.equal((await call(s, '/me', { method: 'POST', body: { token: phone } })).status, 401, 'body token must be refused');
    assert.equal((await call(s, '/logout', { method: 'POST', token: phone })).status, 200);
    assert.equal((await call(s, '/me', { token: phone })).status, 401, 'logged-out token refused');
    assert.equal((await call(s, '/me', { token: web })).status, 200, 'the other session keeps working');
    await new Promise((r) => setTimeout(r, 15));
    const R = await import('../utils/tokenRevocation.js'); await R.revokeAllUserTokens(5); await new Promise((r) => setTimeout(r, 15));
    assert.equal((await call(s, '/me', { token: web })).status, 401, 'everything issued before the revoke-all is refused');
    assert.equal((await call(s, '/me', { token: J.generateToken(user) })).status, 200, 'a new login works');
    // forged tokens
    assert.equal((await call(s, '/me', { token: jsonwebtoken.sign({ userId: 5 }, process.env.JWT_SECRET, { algorithm: 'HS384' }) })).status, 401, 'other algorithm refused');
    assert.equal((await call(s, '/me', { token: jsonwebtoken.sign({ userId: 5 }, 'another-secret-another-secret-123456') })).status, 401, 'wrong secret refused');
  } finally { s.close(); }
});

test('JWT secret: the server refuses to start without a strong JWT_SECRET', () => {
  const run = (secret) => spawnSync(process.execPath, ['--input-type=module', '-e', "await import('./utils/jwt.js')"], { cwd: path.resolve(import.meta.dirname, '..'), env: { PATH: process.env.PATH, ...(secret === undefined ? {} : { JWT_SECRET: secret }) }, encoding: 'utf8' });
  assert.notEqual(run(undefined).status, 0); assert.notEqual(run('short').status, 0);
  assert.equal(run('x'.repeat(40)).status, 0);
});

// ---------------------------------------------------------------- SEC-016 upload content check
test('upload guard: a script renamed to .png is refused and removed, a real image is re-encoded', async () => {
  const { guardUploads } = await import('../utils/imageGuard.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-upload-'));
  const run = async (buf, name) => {
    const file = path.join(dir, name); fs.writeFileSync(file, buf);
    const req = { file: { path: file, fieldname: 'image', originalname: name }, method: 'POST', originalUrl: '/x' }; const res = mkRes(); let nexted = false;
    await guardUploads()(req, res, () => { nexted = true; });
    return { nexted, res, file };
  };
  try {
    const bad = await run(Buffer.from('<html><script>alert(1)</script></html>'), 'photo.png');
    assert.equal(bad.nexted, false); assert.equal(bad.res.statusCode, 400); assert.equal(fs.existsSync(bad.file), false);
    const png = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#f00' } }).png().toBuffer();
    const good = await run(Buffer.concat([png, Buffer.from('PAYLOAD-AFTER-IEND')]), 'ok.png');
    assert.equal(good.nexted, true); assert.equal(fs.readFileSync(good.file).includes('PAYLOAD-AFTER-IEND'), false, 'appended payload removed by re-encoding');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------- SEC-013 public tracking
test('public order tracking returns status and dates only, malformed ids never reach the database', async () => {
  const { trackOrder } = await import('../controllers/orderController.js');
  const row = { orderNumber: 'ORD1', orderStatus: 'shipped', estimatedDelivery: '2026-12-12', updatedAt: new Date(), shippingAddress: { phone: '9876543210', street: '1 Main St' } };
  let queried = 0; Order.findOne = async (q) => { queried++; return q.where.trackingId === 'TRKGOOD123456' ? row : null; };
  const res = mkRes(); await trackOrder({ params: { trackingId: 'TRKGOOD123456' } }, res);
  assert.deepEqual(Object.keys(res.body.data).sort(), ['estimatedDelivery', 'lastUpdated', 'orderNumber', 'orderStatus']);
  assert.doesNotMatch(JSON.stringify(res.body), /9876543210|Main St/);
  queried = 0; const bad = mkRes(); await trackOrder({ params: { trackingId: "' OR 1=1 --" } }, bad);
  assert.equal(bad.statusCode, 404); assert.equal(queried, 0);
});

// ---------------------------------------------------------------- LOG-008 order status (controller)
test('admin order status: invalid jumps are refused with the order unchanged, valid ones pass', async () => {
  const { updateOrderStatus } = await import('../controllers/adminOrderController.js');
  sequelize.transaction = async () => ({ commit: async () => {}, rollback: async () => {}, LOCK: {} });
  User.findByPk = async () => null;
  const mk = (st) => ({ id: 1, orderNumber: 'O1', userId: 3, orderStatus: st, paymentMethod: 'cod', paymentStatus: 'pending', orderItems: [], updates: [], async update(d) { this.updates.push(d); Object.assign(this, d); } });
  const go = async (from, to, body = {}) => { const o = mk(from); Order.findByPk = async () => o; const res = mkRes(); await updateOrderStatus({ params: { id: '1' }, body: { status: to, ...body }, user: { id: 9, role: 'admin' } }, res); return { res, o }; };
  for (const [a, b] of [['shipped', 'pending'], ['shipped', 'cancelled'], ['pending', 'delivered']]) { const { res, o } = await go(a, b); assert.equal(res.statusCode, 400); assert.equal(o.orderStatus, a); }
  assert.equal((await go('pending', 'processing')).res.statusCode, 200);
  const shipped = await go('processing', 'shipped', { deliveryPersonPhone: '9000000000' });
  assert.equal(shipped.res.statusCode, 200); assert.match(shipped.o.trackingId, /^TRK[0-9A-F]{16}$/);
  const cancelled = await go('pending', 'cancelled'); assert.equal(cancelled.o.giftId, null, 'cancel revokes the gift (LOG-021)');
});

// ---------------------------------------------------------------- SEC-017 every admin route is guarded
test('routes: every admin route needs a permission or admin; settings and user changes are admin-only', async () => {
  const routers = {};
  for (const f of ['adminRoutes', 'adminOrderRoutes', 'couponRoutes', 'productRoutes', 'brandRoutes', 'categoryRoutes', 'giftRoutes', 'heroSliderRoutes', 'advertisementRoutes', 'birthdayRoutes', 'reviewRoutes']) routers[f] = (await import(`../routes/${f}.js`)).default;
  routers.settings = (await import('../routes/settingsRoutes.js')).adminSettingsRouter;
  const perm = (name, method, p) => {
    const r = routers[name]; const routerLevel = r.stack.filter((l) => !l.route).map((l) => l.handle);
    const layer = r.stack.find((l) => l.route && l.route.path === p && l.route.methods[method]); assert.ok(layer, `${name} ${method} ${p} exists`);
    const hs = [...routerLevel, ...layer.route.stack.map((s) => s.handle)];
    const guard = hs.find((h) => h.requiredPermission || h.name === 'requireAdmin');
    return guard ? (guard.requiredPermission || 'ADMIN') : null;
  };
  assert.equal(perm('adminRoutes', 'put', '/users/:id'), 'users.manage');
  assert.equal(perm('adminRoutes', 'delete', '/users/:id'), 'users.manage');
  assert.equal(perm('adminRoutes', 'get', '/users/export'), 'users.manage');
  assert.equal(perm('adminRoutes', 'get', '/users/search'), 'customers.view');
  assert.equal(perm('adminOrderRoutes', 'put', '/:id/status'), 'orders.manage');
  assert.equal(perm('couponRoutes', 'delete', '/admin/:id'), 'ADMIN');
  assert.equal(perm('productRoutes', 'post', '/'), 'products.manage');
  assert.equal(perm('settings', 'put', '/shop-info'), 'ADMIN');
  assert.equal(perm('settings', 'get', '/shop-info'), 'dashboard.view', 'reading the admin shop settings needs staff rights');
  // nothing is protected only by the coarse "admin or subadmin" check
  for (const [name, r] of Object.entries(routers)) for (const l of r.stack) if (l.route) {
    const hs = [...r.stack.filter((x) => !x.route).map((x) => x.handle), ...l.route.stack.map((s) => s.handle)];
    if (hs.some((h) => h.name === 'requireAdminOrSubadmin')) assert.ok(hs.some((h) => h.requiredPermission || h.name === 'requireAdmin'), `${name} ${l.route.path} only has the coarse role check`);
  }
});

test('hard delete (?hardDelete=true) of products is admin-only', async () => {
  const { deleteProduct } = await import('../controllers/productController.js');
  sequelize.transaction = async () => { throw new Error('the database must not be reached'); };
  const res = mkRes(); await deleteProduct({ params: { id: '1' }, query: { hardDelete: 'true' }, user: { id: 2, role: 'subadmin' } }, res);
  assert.equal(res.statusCode, 403); assert.equal(res.body.code, 'PERMISSION_DENIED');
});

// ---------------------------------------------------------------- SEC-015 error responses
test('server errors do not leak internal text in production', async () => {
  const src = fs.readFileSync(path.resolve(import.meta.dirname, '../server.js'), 'utf8').replace(/\r\n/g, '\n');
  const block = src.slice(src.indexOf('// Global error handler'), src.indexOf('// Database synchronization'));
  const app = express();
  app.get('/boom', () => { throw new Error('SQLSTATE secret table users_xyz'); });
  new Function('app', 'allowedOrigins', 'reportError', block)(app, ['https://shop.example.com'], () => {});
  const s = await serve(app); process.env.NODE_ENV = 'production';
  try { const r = await call(s, '/boom'); assert.equal(r.status, 500); assert.equal(r.body.message, 'Internal server error'); assert.doesNotMatch(JSON.stringify(r.body), /SQLSTATE|users_xyz/); }
  finally { process.env.NODE_ENV = 'test'; s.close(); }
});
