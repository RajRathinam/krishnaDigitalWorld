import './setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';

// PERF-011: pieces that let more than one server process run side by side
const { sequelize } = await import('../models/index.js');
const { runExclusive, _lockName } = await import('../utils/dbLock.js');
const S = await import('../utils/rateLimitStore.js');

const fakeDb = (grant) => {
  const calls = []; let rolledBack = 0;
  const origT = sequelize.transaction, origQ = sequelize.query;
  sequelize.transaction = async () => ({ rollback: async () => { rolledBack++; } });
  sequelize.query = async (sql, opts) => {
    calls.push({ sql, key: opts.replacements[0], t: !!opts.transaction });
    return /GET_LOCK/.test(sql) ? [[{ got: grant ? 1 : 0 }], 1] : [[{ r: 1 }], 1];
  };
  return { calls, rolled: () => rolledBack, restore: () => { sequelize.transaction = origT; sequelize.query = origQ; } };
};

test('runExclusive: runs when the lock is free, releases it, and uses one pinned connection', async () => {
  const db = fakeDb(true);
  try {
    const r = await runExclusive('job:test', async () => 42);
    assert.deepEqual(r, { ran: true, value: 42 });
    assert.deepEqual(db.calls.map((c) => /GET_LOCK/.test(c.sql) ? 'get' : 'release'), ['get', 'release']);
    assert.ok(db.calls.every((c) => c.t));
    assert.equal(db.calls[0].key, db.calls[1].key);
    assert.equal(db.rolled(), 1);
  } finally { db.restore(); }
});

test('runExclusive: another instance holds the lock -> skipped, function never runs, nothing to release', async () => {
  const db = fakeDb(false);
  try {
    let ran = false;
    const r = await runExclusive('job:test', async () => { ran = true; });
    assert.deepEqual(r, { ran: false });
    assert.equal(ran, false);
    assert.equal(db.calls.length, 1);
    assert.equal(db.rolled(), 1);
  } finally { db.restore(); }
});

test('runExclusive: a throwing job still releases the lock; lock names are database-specific and <= 64 chars', async () => {
  const db = fakeDb(true);
  try {
    await assert.rejects(() => runExclusive('job:test', async () => { throw new Error('boom'); }), /boom/);
    assert.equal(db.calls.length, 2);
    assert.match(db.calls[1].sql, /RELEASE_LOCK/);
    assert.equal(db.rolled(), 1);
  } finally { db.restore(); }
  assert.ok(_lockName('x'.repeat(200)).length <= 64);
  assert.match(_lockName('job:a'), /^ci_test:job:a$/);
});

test('rate-limit store: memory without REDIS_URL, falls back when Redis packages/connection are missing, shared when available', async () => {
  S._resetRateLimitStore();
  assert.equal(await S.initRateLimitStore({}), 'memory');
  assert.equal(S.nextRateLimitStore(), undefined);

  S._resetRateLimitStore();
  const missing = async () => { throw new Error("Cannot find package 'redis'"); };
  assert.equal(await S.initRateLimitStore({ REDIS_URL: 'redis://x' }, missing), 'memory');
  assert.equal(S.nextRateLimitStore(), undefined);

  S._resetRateLimitStore();
  const created = [];
  class FakeStore { constructor(o) { this.o = o; created.push(o); } }
  const loader = async (m) => m === 'redis'
    ? { createClient: ({ url }) => ({ url, on() {}, connect: async () => {}, sendCommand: async () => 'OK' }) }
    : { RedisStore: FakeStore };
  assert.equal(await S.initRateLimitStore({ REDIS_URL: 'redis://x' }, loader), 'redis');
  const a = S.nextRateLimitStore(), b = S.nextRateLimitStore();
  assert.ok(a instanceof FakeStore && b instanceof FakeStore);
  assert.notEqual(a.o.prefix, b.o.prefix); // every limiter has its own counters
  assert.equal(S.rateLimitStoreMode(), 'redis');
  S._resetRateLimitStore();
});

test('database pool is sized from DB_POOL_MAX (default 10, was a fixed 5)', async () => {
  assert.equal(sequelize.options.pool.max, 10);
  const { execFileSync } = await import('node:child_process');
  const out = execFileSync(process.execPath, ['--input-type=module', '-e',
    "import './tests/setup.js'; const m = await import('./config/database.js'); process.stdout.write(String(m.default.options.pool.max))"],
  { env: { ...process.env, DB_POOL_MAX: '25' }, cwd: new URL('..', import.meta.url) }).toString().trim();
  assert.equal(out, '25');
});

test('rate limiter module loads with the default memory store (no Redis configured)', async () => {
  const R = await import('../middleware/rateLimiter.js');
  assert.equal(typeof R.apiLimiter, 'function');
  assert.equal(typeof R.otpVerifyLimiter, 'function');
});
