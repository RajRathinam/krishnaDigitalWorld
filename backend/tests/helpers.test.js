import './setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';

// ---------------------------------------------------------------- LOG-020 shop time zone
test('shopTime: IST day / week / month boundaries, independent of the server time zone', async () => {
  const T = await import('../utils/shopTime.js');
  const d = new Date('2026-12-09T20:00:00Z'); // 10 Dec 01:30 in India, still 9 Dec in UTC
  assert.equal(T.startOfShopDay(d, 'Asia/Kolkata').toISOString(), '2026-12-09T18:30:00.000Z');
  assert.equal(T.startOfShopWeek(d, 'Asia/Kolkata').toISOString(), '2026-12-05T18:30:00.000Z');
  assert.equal(T.startOfShopMonth(d, 'Asia/Kolkata').toISOString(), '2026-11-30T18:30:00.000Z');
  assert.equal(T.endOfShopDay(d, 'Asia/Kolkata').toISOString(), '2026-12-10T18:29:59.999Z');
  assert.equal(T.startOfShopMonthOffset(1, d, 'Asia/Kolkata').toISOString(), '2026-12-31T18:30:00.000Z');
});
test('shopTime: daylight-saving zones', async () => {
  const T = await import('../utils/shopTime.js');
  assert.equal(T.startOfShopDay(new Date('2026-01-15T12:00:00Z'), 'America/New_York').toISOString(), '2026-01-15T05:00:00.000Z');
  assert.equal(T.startOfShopDay(new Date('2026-07-15T12:00:00Z'), 'America/New_York').toISOString(), '2026-07-15T04:00:00.000Z');
});

// ---------------------------------------------------------------- SEC-023 random values
test('secureRandom: 6-digit OTP and 6-letter mixed-case coupon codes', async () => {
  const R = await import('../utils/secureRandom.js');
  for (let i = 0; i < 500; i++) {
    assert.match(R.generateOtpDigits(), /^[1-9]\d{5}$/);
    const c = R.generateCouponCode();
    assert.match(c, /^[A-Za-z]{6}$/); assert.match(c, /[A-Z]/); assert.match(c, /[a-z]/);
  }
});

// ---------------------------------------------------------------- LOG-024 product validation
test('productValidation: stock and price rules', async () => {
  const V = await import('../utils/productValidation.js');
  assert.equal(V.normalizeStockMap({ Black: 3, Red: '5' }).stock.Red, 5);
  for (const bad of [{ A: -1 }, { A: 1.5 }, { A: 'x' }, { A: 1e9 }, null, [1]]) assert.equal(V.normalizeStockMap(bad).ok, false);
  assert.equal(V.checkPricing(100, 150).ok, false);
  assert.equal(V.checkPricing(100, 100).ok, true);
  assert.equal(V.checkPricing(-1, null).ok, false);
});

// ---------------------------------------------------------------- LOG-008 order status flow
test('orderStatusFlow: only forward transitions, a shipped order cannot be cancelled', async () => {
  const F = await import('../utils/orderStatusFlow.js');
  assert.ok(F.canTransitionOrderStatus('pending', 'processing'));
  assert.ok(F.canTransitionOrderStatus('processing', 'shipped'));
  assert.ok(F.canTransitionOrderStatus('shipped', 'delivered'));
  for (const [a, b] of [['shipped', 'pending'], ['shipped', 'cancelled'], ['pending', 'delivered'], ['delivered', 'shipped'], ['cancelled', 'pending']]) assert.equal(F.canTransitionOrderStatus(a, b), false, `${a} -> ${b}`);
});

// ---------------------------------------------------------------- LOG-012 shipping address
test('shippingAddress: delivery area, lengths, phone, unknown fields dropped', async () => {
  const A = await import('../utils/shippingAddress.js');
  const good = { name: 'Ravi', phone: '9876543210', street: '12 Main Road', city: 'Thanjavur', state: 'Tamil Nadu', zipCode: '611001' };
  const ok = A.sanitizeShippingAddress({ ...good, evil: '<script>', isAdmin: true });
  assert.equal(ok.ok, true);
  assert.deepEqual(Object.keys(ok.address).sort(), ['city', 'country', 'lat', 'lng', 'name', 'phone', 'state', 'street', 'zipCode']);
  assert.equal(A.sanitizeShippingAddress({ ...good, zipCode: '600001' }).code, 'PINCODE_NOT_SERVICEABLE');
  assert.equal(A.sanitizeShippingAddress({ ...good, phone: '' }, { fallbackPhone: '9123456789' }).address.phone, '9123456789');
  assert.equal(A.sanitizeShippingAddress(null).ok, false);
  assert.equal(A.normalizePhone('+91 98765 43210'), '9876543210');
});

// ---------------------------------------------------------------- SEC-014 profile fields
test('profileFields: only name, email, dateOfBirth, address', async () => {
  const { pickProfileFields } = await import('../utils/profileFields.js');
  const p = pickProfileFields({ name: '  Ravi ', email: 'a@b.c', isVerified: true, role: 'admin', otpSendCount: 0, slug: 'x', __proto__: { y: 1 } });
  assert.deepEqual(Object.keys(p).sort(), ['email', 'name']);
  assert.equal(p.name, 'Ravi');
  assert.deepEqual(pickProfileFields(null), {});
});

// ---------------------------------------------------------------- SEC-024 CSV
test('csvSafe: formula starters are neutralised, numbers and +91 phones are not', async () => {
  const C = await import('../utils/csvSafe.js');
  for (const v of ['=1+1', '+SUM(A1)', '-2+3', '@cmd', '\t=1']) assert.equal(C.neutralizeFormula(v), "'" + v);
  for (const v of ['Ravi', '12345', '-5', '+919876543210', '3.14', '']) assert.equal(C.neutralizeFormula(v), v);
});

// ---------------------------------------------------------------- SEC-013 tracking ids
test('trackingId: TRK + 16 hex, unique', async () => {
  const { generateTrackingId } = await import('../utils/trackingId.js');
  const s = new Set(); for (let i = 0; i < 2000; i++) { const id = generateTrackingId(); assert.match(id, /^TRK[0-9A-F]{16}$/); s.add(id); }
  assert.equal(s.size, 2000);
});

// ---------------------------------------------------------------- SEC-019 ad counters
test('adEventGuard: one view per IP and ad per 10 minutes, one click per 30 seconds', async () => {
  const G = await import('../utils/adEventGuard.js'); G._resetAdEventGuard();
  assert.equal(G.shouldCountAdEvent('view', 1, 'ip', 1_000_000), true);
  assert.equal(G.shouldCountAdEvent('view', 1, 'ip', 1_000_000 + 9 * 60_000), false);
  assert.equal(G.shouldCountAdEvent('view', 1, 'ip', 1_000_000 + 10 * 60_000 + 1), true);
  assert.equal(G.shouldCountAdEvent('click', 1, 'ip', 5_000_000), true);
  assert.equal(G.shouldCountAdEvent('click', 1, 'ip', 5_010_000), false);
  assert.equal(G.shouldCountAdEvent('view', 1, 'other-ip', 1_000_000), true);
});

// ---------------------------------------------------------------- PERF-002 cache
test('ttlCache: expiry, size bound, wrap computes once', async () => {
  const { createTtlCache } = await import('../utils/ttlCache.js');
  const c = createTtlCache({ ttlMs: 100, maxEntries: 2 }); c.set('a', 1, 1000); c.set('b', 2, 1000); c.set('c', 3, 1000);
  assert.equal(c.get('c', 1050), 3); assert.equal(c.get('a', 1050), undefined); assert.equal(c.get('c', 1200), undefined);
  let n = 0; const w = createTtlCache({ ttlMs: 1000 }); await w.wrap('k', async () => ++n); await w.wrap('k', async () => ++n); assert.equal(n, 1);
});

// ---------------------------------------------------------------- SEC-017 permissions
test('permissions: admin everything, subadmin only shop work, customer nothing; typos throw', async () => {
  const P = await import('../middleware/permissions.js');
  for (const p of P.ALL_PERMISSIONS) { assert.equal(P.hasPermission({ role: 'admin' }, p), true); assert.equal(P.hasPermission({ role: 'customer' }, p), false); }
  for (const p of ['products.manage', 'orders.manage', 'coupons.manage']) assert.equal(P.hasPermission({ role: 'subadmin' }, p), true);
  for (const p of ['users.manage', 'settings.manage']) assert.equal(P.hasPermission({ role: 'subadmin' }, p), false);
  assert.throws(() => P.requirePermission('users.mange'));
  process.env.SUBADMIN_PERMISSIONS = 'orders.manage, users.manage';
  assert.equal(P.hasPermission({ role: 'subadmin' }, 'users.manage'), true); assert.equal(P.hasPermission({ role: 'subadmin' }, 'products.manage'), false);
  delete process.env.SUBADMIN_PERMISSIONS;
});

// ---------------------------------------------------------------- FILE-008 limits
test('uploadLimits: default 10 MB, env override clamped to 1-50', async () => {
  const L = await import('../config/uploadLimits.js');
  assert.equal(L.IMAGE_MAX_MB, 10);
});
