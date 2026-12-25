import './setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const REPO = path.resolve(ROOT, '..');
const read = (p) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');

// ---------------------------------------------------------------- .env.example is complete (TECH-007)
test('.env.example lists every environment variable the backend code reads', () => {
  const documented = new Set(read(path.join(ROOT, '.env.example')).split('\n').filter((l) => /^[A-Z][A-Z0-9_]*=/.test(l)).map((l) => l.split('=')[0]));
  const IGNORE = new Set(['PATH', 'TEST_VERBOSE', 'NODE_ENV_']); // not configuration
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (['node_modules', 'tests', 'uploads', 'scripts', 'logs'].includes(e.name)) return [];
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : e.name.endsWith('.js') || e.name.endsWith('.cjs') ? [p] : [];
  });
  const used = new Map();
  for (const file of walk(ROOT)) {
    const src = read(file);
    for (const m of src.matchAll(/process\.env\.([A-Z][A-Z0-9_]+)/g)) used.set(m[1], file);
    for (const m of src.matchAll(/\benv(?:Int|Bool|Str)?\('([A-Z][A-Z0-9_]+)'/g)) used.set(m[1], file);
  }
  const missing = [...used].filter(([name]) => !documented.has(name) && !IGNORE.has(name)).map(([n, f]) => `${n} (${path.relative(ROOT, f)})`);
  assert.deepEqual(missing, [], 'add these to backend/.env.example');
});

test('.env.example contains no real secret values', () => {
  const lines = read(path.join(ROOT, '.env.example')).split('\n').filter((l) => /^[A-Z][A-Z0-9_]*=/.test(l));
  for (const l of lines) {
    const [k, v] = [l.split('=')[0], l.split('=').slice(1).join('=').split('#')[0].trim()];
    if (/SECRET|PASSWORD|KEY|TOKEN|PASS$/.test(k)) assert.ok(v === '' || v === 'change-me', `${k} must be empty or a placeholder`);
    assert.doesNotMatch(v, /^[A-Za-z0-9+/=_-]{32,}$/, `${k} looks like a real secret`);
  }
});

// ---------------------------------------------------------------- default admin (TECH-007)
test('default admin: nothing is created without a valid phone, or when an admin already exists', async () => {
  const { ensureDefaultAdmin } = await import('../services/defaultAdmin.js');
  const mkUser = ({ admins = 0, taken = false } = {}) => { const created = []; return { created, count: async () => admins, findOne: async () => (taken ? { id: 7 } : null), create: async (v) => { created.push(v); return { id: 1, ...v }; } }; };
  const run = (env, o) => { const User = mkUser(o); return ensureDefaultAdmin({ User, env, log: () => {} }).then((r) => ({ r, User })); };
  assert.equal((await run({})).r.reason, 'not-configured');                       // the old code used 9999999999 here
  assert.equal((await run({ DEFAULT_ADMIN_PHONE: '9999' })).r.reason, 'invalid-phone');
  assert.equal((await run({ DEFAULT_ADMIN_PHONE: '1234567890' })).r.reason, 'invalid-phone');
  const exists = await run({ DEFAULT_ADMIN_PHONE: '9876543210' }, { admins: 1 }); assert.equal(exists.r.reason, 'admin-exists'); assert.equal(exists.User.created.length, 0);
  assert.equal((await run({ DEFAULT_ADMIN_PHONE: '9876543210' }, { taken: true })).r.reason, 'phone-in-use');
  const ok = await run({ DEFAULT_ADMIN_PHONE: ' 9876543210 ' }); assert.equal(ok.r.created, true); assert.equal(ok.User.created[0].role, 'admin'); assert.equal(ok.User.created[0].phone, '9876543210');
});

test('server.js: no hard-coded admin number, DB_SYNC switch and graceful shutdown are in place', () => {
  const s = read(path.join(ROOT, 'server.js'));
  assert.doesNotMatch(s, /9999999999/);
  assert.match(s, /process\.env\.DB_SYNC !== 'false'/);
  assert.match(s, /httpServer\.close/);
  assert.match(s, /process\.on\('SIGTERM'/);
});

// ---------------------------------------------------------------- deployment files
test('Dockerfile: non-root user, production dependencies only, health check, volume for uploads, node as main process', () => {
  const d = read(path.join(ROOT, 'Dockerfile'));
  assert.match(d, /^FROM node:22/m); assert.match(d, /npm ci --omit=dev/); assert.match(d, /^USER node/m);
  assert.match(d, /HEALTHCHECK[\s\S]*\/api\/health/); assert.match(d, /CMD \["node", "server\.js"\]/); assert.match(d, /\/app\/uploads/);
  assert.doesNotMatch(d, /COPY \.env/);
  const ign = read(path.join(ROOT, '.dockerignore'));
  for (const x of ['node_modules', '.env', 'uploads']) assert.match(ign, new RegExp('^' + x.replace('.', '\\.') + '$', 'm'));
});

test('docker-compose.yml: database is not published, API waits for it, secrets come from the environment', () => {
  const c = read(path.join(REPO, 'docker-compose.yml'));
  const svc = (name) => { const m = c.match(new RegExp(`^  ${name}:\\n([\\s\\S]*?)(?=^  \\w|^\\w|$(?![\\s\\S]))`, 'm')); assert.ok(m, `service ${name} exists`); return m[1]; };
  const db = svc('db'), api = svc('api');
  assert.doesNotMatch(db, /^    ports:/m, 'MySQL must not be published');
  assert.match(api, /condition: service_healthy/);
  assert.match(api, /- uploads:\/app\/uploads/);
  assert.match(db, /MYSQL_PASSWORD: \$\{DB_PASSWORD:\?/); assert.match(db, /MYSQL_ROOT_PASSWORD: \$\{DB_ROOT_PASSWORD:\?/); // required, no default password in the file
  assert.match(api, /stop_grace_period: 15s/);
});

test('PM2 file runs a single instance with a stop timeout longer than the graceful shutdown', async () => {
  const cfg = (await import('node:module')).createRequire(import.meta.url)(path.join(ROOT, 'ecosystem.config.cjs'));
  const app = cfg.apps[0];
  assert.equal(app.instances, 1); assert.equal(app.script, 'server.js'); assert.ok(app.kill_timeout > 10000);
});

test('backup.sh is valid bash, never puts the password on a command line, and verifies what it wrote', () => {
  const f = path.join(ROOT, 'scripts', 'backup.sh'); const s = read(f);
  assert.match(s, /--defaults-extra-file/); assert.doesNotMatch(s, /-p"?\$\{?DB_PASSWORD/); assert.match(s, /gzip -t/); assert.match(s, /--single-transaction/);
  const r = spawnSync('bash', ['-n', f], { encoding: 'utf8' });
  if (!r.error) assert.equal(r.status, 0, r.stderr);
});

test('backup.sh really writes a database dump and an uploads archive, checks them and prunes old ones (stub mysqldump)', () => {
  const probe = spawnSync('bash', ['-c', 'command -v tar && command -v gzip'], { encoding: 'utf8' });
  if (probe.error || probe.status !== 0) return; // no bash / tar here (plain Windows): the CI runner has them
  const tmp = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR || process.env.TEMP || '/tmp'), 'ci-backup-'));
  try {
    fs.mkdirSync(path.join(tmp, 'backend', 'scripts'), { recursive: true }); fs.mkdirSync(path.join(tmp, 'backend', 'uploads'));
    fs.copyFileSync(path.join(ROOT, 'scripts', 'backup.sh'), path.join(tmp, 'backend', 'scripts', 'backup.sh'));
    fs.writeFileSync(path.join(tmp, 'backend', 'uploads', 'a.txt'), 'photo');
    fs.mkdirSync(path.join(tmp, 'bin')); fs.writeFileSync(path.join(tmp, 'bin', 'mysqldump'), '#!/usr/bin/env bash\necho "-- fake dump of $*"\n', { mode: 0o755 });
    const dest = path.join(tmp, 'out'); fs.mkdirSync(dest);
    const old = path.join(dest, 'db-19990101-000000.sql.gz'); fs.writeFileSync(old, 'x'); fs.utimesSync(old, new Date('1999-01-01'), new Date('1999-01-01'));
    const posix = (p) => p.replace(/\\/g, '/');
    const r = spawnSync('bash', [posix(path.join(tmp, 'backend', 'scripts', 'backup.sh')), posix(dest)], { encoding: 'utf8', env: { ...process.env, PATH: posix(path.join(tmp, 'bin')) + ':' + process.env.PATH, DB_NAME: 'x', DB_USER: 'u', DB_PASSWORD: 'p' } });
    assert.equal(r.status, 0, r.stderr + r.stdout);
    const files = fs.readdirSync(dest);
    assert.ok(files.some((f) => /^db-\d{8}-\d{6}\.sql\.gz$/.test(f)) && files.some((f) => /^uploads-\d{8}-\d{6}\.tar\.gz$/.test(f)), files.join());
    assert.equal(files.includes('db-19990101-000000.sql.gz'), false, 'a backup older than KEEP_DAYS is removed');
    assert.doesNotMatch(r.stdout + r.stderr, /password/i, 'the password is never printed');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------- start-up smoke test (found a real ordering bug during TECH-005)
test('server.js starts: every module loads, .env is read first, logs are JSON in production, and a missing database is a clear fatal error', () => {
  const r = spawnSync(process.execPath, ['server.js'], {
    cwd: ROOT, encoding: 'utf8', timeout: 45000,
    env: { PATH: process.env.PATH, NODE_ENV: 'production', PORT: '0', JWT_SECRET: 'ci-test-secret-ci-test-secret-ci-test-secret', OTP_SECRET_KEY: 'k',
      DB_HOST: '127.0.0.1', DB_PORT: '1', DB_NAME: 'x', DB_USER: 'x', DB_PASSWORD: 'x', PHONEPE_CLIENT_ID: 'd', PHONEPE_CLIENT_SECRET: 'd' },
  });
  const lines = (r.stdout + '\n' + r.stderr).split('\n').filter((l) => l.startsWith('{')).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  assert.ok(lines.length >= 5, 'structured JSON log lines are written\n' + r.stderr.slice(0, 500));
  assert.ok(lines.some((l) => /Testing database connection/.test(l.msg)), 'start-up reached the database step (all imports evaluated)');
  assert.ok(lines.some((l) => l.level === 'error' && /Unable to start server/.test(l.msg)), 'the unreachable database is reported');
  assert.notEqual(r.status, 0, 'and the process exits with an error');
});

test('boot module loads .env before anything else needs it', () => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TEMP || process.env.TMPDIR || '/tmp'), 'ci-boot-'));
  try {
    fs.writeFileSync(path.join(dir, '.env'), 'JWT_SECRET=' + 'z'.repeat(40) + '\n');
    const url = (p) => 'file:///' + path.join(ROOT, p).replace(/\\/g, '/').replace(/^\//, '');
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', `await import('${url('utils/loggerBoot.js')}'); await import('${url('utils/jwt.js')}'); console.error('LOADED')`], { cwd: dir, env: { PATH: process.env.PATH }, encoding: 'utf8' });
    assert.match(r.stderr + r.stdout, /LOADED/, r.stderr.slice(0, 400));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
