import './setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRunner, createMigrationFile, listMigrationFiles, BASELINE } from '../utils/migrationRunner.js';

const REAL_DIR = path.resolve(import.meta.dirname, '..', 'migrations');
const mkStore = ({ existingSchema = false, locked = false } = {}) => {
  const done = []; let table = false;
  return { done, get table() { return table; },
    applied: async () => [...done].sort(), ensureTable: async () => { table = true; }, mark: async (n) => { done.push(n); }, unmark: async (n) => { done.splice(done.indexOf(n), 1); },
    hasExistingSchema: async () => existingSchema, lock: async () => !locked, unlock: async () => {} };
};
const mkDir = (files) => { const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'ci-mig-')); for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), body); return dir; };
const ok = (tag, extra = '') => `export const description = '${tag}'; export const up = async ({ log }) => { log('${tag}'); };${extra}`;

test('runner: pending migrations run once each, in file-name order, and are recorded', async () => {
  const dir = mkDir({ '0002_b.js': ok('b'), '0001_a.js': ok('a'), '0003_c.js': ok('c'), 'notes.txt': 'x' });
  const logs = []; const store = mkStore();
  const r = createRunner({ store, dir, ctx: { log: (m) => logs.push(m) } });
  assert.deepEqual((await r.status()).map((s) => [s.name, s.applied]), [['0001_a', false], ['0002_b', false], ['0003_c', false]]);
  assert.deepEqual(await r.up(), ['0001_a', '0002_b', '0003_c']);
  assert.deepEqual(logs, ['a', 'b', 'c']); assert.equal(store.table, true);
  assert.deepEqual(await r.up(), [], 'a second run does nothing');
  assert.ok((await r.status()).every((s) => s.applied));
});

test('runner: a failing migration is not recorded and stops the run; after the fix it continues', async () => {
  const dir = mkDir({ '0001_a.js': ok('a'), '0002_bad.js': "export const up = async () => { throw new Error('boom'); };", '0003_c.js': ok('c') });
  const store = mkStore(); const r = createRunner({ store, dir, ctx: { log() {} } });
  await assert.rejects(() => r.up(), /boom/);
  assert.deepEqual(store.done, ['0001_a'], '0003 did not run and 0002 was not recorded');
  fs.writeFileSync(path.join(dir, '0002_bad.js'), ok('fixed'));
  assert.deepEqual(await r.up(), ['0002_bad', '0003_c']);
});

test('runner: --to stops after the named migration', async () => {
  const dir = mkDir({ '0001_a.js': ok('a'), '0002_b.js': ok('b'), '0003_c.js': ok('c') });
  const r = createRunner({ store: mkStore(), dir, ctx: { log() {} } });
  assert.deepEqual(await r.up({ to: '0002_b' }), ['0001_a', '0002_b']);
});

test('runner: an existing database (tables built by sync) records the baseline without running it; a new database runs it', async () => {
  const body = "export const description = 'baseline'; export const up = async ({ sync }) => { await sync(); };";
  let synced = 0; const ctx = { sync: async () => { synced++; }, log() {} };
  const dirA = mkDir({ [BASELINE + '.js']: body, '0002_x.js': ok('x') });
  const existing = mkStore({ existingSchema: true }); const a = createRunner({ store: existing, dir: dirA, ctx });
  assert.deepEqual(await a.up(), ['0002_x']); assert.equal(synced, 0); assert.ok(existing.done.includes(BASELINE));
  const fresh = mkStore({ existingSchema: false }); const b = createRunner({ store: fresh, dir: dirA, ctx });
  assert.deepEqual(await b.up(), [BASELINE, '0002_x']); assert.equal(synced, 1);
});

test('runner: refuses to run while another run holds the lock', async () => {
  const dir = mkDir({ '0001_a.js': ok('a') });
  const r = createRunner({ store: mkStore({ locked: true }), dir, ctx: { log() {} } });
  await assert.rejects(() => r.up(), /in progress/);
});

test('runner: down reverts only the last migration and only when it has a down', async () => {
  const dir = mkDir({ '0001_a.js': ok('a', " export const down = async ({ log }) => { log('undo a'); };"), '0002_b.js': ok('b') });
  const logs = []; const store = mkStore(); const r = createRunner({ store, dir, ctx: { log: (m) => logs.push(m) } });
  await r.up();
  await assert.rejects(() => r.down(), /cannot be reverted/);
  fs.writeFileSync(path.join(dir, '0002_b.js'), ok('b', " export const down = async ({ log }) => { log('undo b'); };"));
  assert.equal(await r.down(), '0002_b'); assert.deepEqual(store.done, ['0001_a']); assert.ok(logs.includes('undo b'));
  assert.equal(await r.down(), '0001_a'); assert.equal(await r.down(), null);
});

test('migrate:create makes the next numbered file with a safe name and never overwrites', () => {
  const dir = mkDir({ '0001_a.js': ok('a'), '0007_z.js': ok('z') });
  const f = createMigrationFile(dir, 'Add Loyalty Points!');
  assert.equal(f, '0008_add_loyalty_points.js'); assert.match(fs.readFileSync(path.join(dir, f), 'utf8'), /export const up/);
  assert.throws(() => createMigrationFile(dir, '   '));
  assert.deepEqual(listMigrationFiles(dir), ['0001_a.js', '0007_z.js', '0008_add_loyalty_points.js']);
});

// ---------------------------------------------------------------- the real migrations of this repository
test('repository migrations: numbered without gaps, each has a description and an up', async () => {
  const files = listMigrationFiles(REAL_DIR);
  assert.ok(files.length >= 5); assert.equal(files[0], BASELINE + '.js');
  files.forEach((f, i) => assert.equal(Number(f.slice(0, 4)), i + 1, `${f} is out of sequence`));
  for (const f of files) { const m = await import(new URL('file:///' + path.join(REAL_DIR, f).replace(/\\/g, '/')).href); assert.equal(typeof m.up, 'function', f); assert.ok(m.description, f); }
});

test('0005 indexes: up creates the missing ones, down drops them', async () => {
  const m = await import(new URL('file:///' + path.join(REAL_DIR, '0005_add_indexes.js').replace(/\\/g, '/')).href);
  const stmts = []; const present = new Set();
  const query = async (sql, p = []) => {
    if (/information_schema\.COLUMNS/.test(sql)) return ['order_status', 'created_at', 'user_id', 'payment_status', 'is_active', 'category_id', 'is_read', 'phone', 'purpose', 'is_used'].map((c) => ({ c }));
    if (/information_schema\.STATISTICS/.test(sql) && /GROUP|ORDER BY INDEX_NAME/.test(sql.replace(/\s+/g, ' '))) return [];
    if (/index_name = \?/.test(sql)) return present.has(p[1]) ? [{ x: 1 }] : [];
    return [];
  };
  await m.up({ query, exec: async (s) => { stmts.push(s); [...s.matchAll(/ADD INDEX `(\w+)`/g)].forEach((x) => present.add(x[1])); }, log() {} });
  assert.equal(stmts.length, 9); assert.ok(stmts.every((s) => /^ALTER TABLE `\w+` ADD INDEX/.test(s)));
  const drops = []; await m.down({ query, exec: async (s) => drops.push(s), log() {} });
  assert.equal(drops.length, 9); assert.ok(drops.every((s) => /DROP INDEX/.test(s)));
});

test('0004 constraints: blocked rows keep the migration pending with a readable list; clean ones are still added', async () => {
  const m = await import(new URL('file:///' + path.join(REAL_DIR, '0004_add_missing_constraints.js').replace(/\\/g, '/')).href);
  const stmts = [];
  const query = async (sql, p = []) => {
    const s = sql.replace(/\s+/g, ' ');
    if (/information_schema\.STATISTICS/.test(s)) return [];
    if (/information_schema\.KEY_COLUMN_USAGE/.test(s)) return [];
    if (/^SELECT COUNT\(\*\) AS n FROM \(SELECT 1 FROM `offline_gift_claims`/.test(s)) return [{ n: 35 }];
    if (/GROUP BY .* HAVING COUNT\(\*\) > 1 ORDER BY copies/.test(s) && /offline_gift_claims/.test(s)) return [{ bill_number: '1', copies: 21 }];
    if (/^SELECT COUNT\(\*\) AS n FROM/.test(s)) return [{ n: 0 }];
    return [];
  };
  await assert.rejects(() => m.up({ query, exec: async (s) => { stmts.push(s); }, log() {} }), (e) => /clean these rows first/.test(e.message) && /claims-bill-unique: 35/.test(e.message) && /"bill_number":"1"/.test(e.message));
  assert.ok(stmts.length >= 4, 'the constraints that had no problem were added before reporting');
  assert.ok(stmts.every((s) => !/uniq_offline_claims_bill_number/.test(s)), 'the blocked one was not attempted');
});

test('package.json has the migrate scripts', () => {
  const pkg = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '..', 'package.json'), 'utf8'));
  for (const s of ['migrate', 'migrate:status', 'migrate:down', 'migrate:create']) assert.ok(pkg.scripts[s], s);
});
