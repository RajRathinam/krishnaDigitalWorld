/**
 * DB-003: a small migration runner (no extra dependency).
 *
 *   migrations/NNNN_name.js      export const description = '...'; export const up = async (ctx) => {...}; export const down = async (ctx) => {...} (optional)
 *   table schema_migrations      name, applied_at, duration_ms - what has run
 *   npm run migrate:status | migrate | migrate:down | migrate:create <name>
 *
 * ctx = { query(sql, replacements) -> rows, exec(sql), sync(), log(msg) }
 * Rules: migrations run in file-name order, each once; a migration that throws is NOT recorded and stops the run (fix, run again - migrations are
 * written to be safe to repeat); a MySQL advisory lock stops two servers from migrating at the same moment; DDL cannot be rolled back by MySQL,
 * so "down" exists only where it is really reversible.
 * An existing database that was built by sequelize.sync() already contains the baseline: 0001_baseline is recorded as done without running.
 */
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';

export const BASELINE = '0001_baseline';
const NAME = /^\d{4}_[a-z0-9_]+\.js$/;

export const listMigrationFiles = (dir) => fs.readdirSync(dir).filter((f) => NAME.test(f)).sort();

export const loadMigration = async (dir, file) => {
  const full = path.join(dir, file);
  const st = fs.statSync(full);
  // the file's size and time are part of the URL, so a migration that was edited is never served from the module cache
  const mod = await import(pathToFileURL(full).href + `?v=${st.size}-${Math.round(st.mtimeMs)}`);
  if (typeof mod.up !== 'function') throw new Error(`${file}: it must export an async function "up"`);
  return { name: file.replace(/\.js$/, ''), description: mod.description || '', up: mod.up, down: mod.down };
};

/** store backed by the real database (Sequelize) */
export const createSequelizeStore = (sequelize) => {
  const tableExists = async (name) => (await sequelize.query('SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?', { replacements: [name], type: 'SELECT' }))[0].n > 0;
  return {
    async applied() {
      if (!(await tableExists('schema_migrations'))) return [];
      return (await sequelize.query('SELECT name, applied_at, duration_ms FROM schema_migrations ORDER BY name', { type: 'SELECT' })).map((r) => r.name);
    },
    async ensureTable() {
      await sequelize.query('CREATE TABLE IF NOT EXISTS schema_migrations (name VARCHAR(190) NOT NULL PRIMARY KEY, applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, duration_ms INT NULL)');
    },
    async mark(name, ms) { await sequelize.query('INSERT INTO schema_migrations (name, duration_ms) VALUES (?, ?)', { replacements: [name, Math.round(ms)] }); },
    async unmark(name) { await sequelize.query('DELETE FROM schema_migrations WHERE name = ?', { replacements: [name] }); },
    async hasExistingSchema() { return tableExists('users'); },
    async lock() { const r = await sequelize.query("SELECT GET_LOCK('krishna_migrations', 15) AS got", { type: 'SELECT' }); return Number(r[0].got) === 1; },
    async unlock() { await sequelize.query("SELECT RELEASE_LOCK('krishna_migrations')", { type: 'SELECT' }); },
  };
};

export const createRunner = ({ store, dir, ctx, log = () => {} }) => {
  const all = async () => Promise.all(listMigrationFiles(dir).map((f) => loadMigration(dir, f)));

  const status = async () => {
    const done = new Set(await store.applied());
    return (await all()).map((m) => ({ name: m.name, description: m.description, applied: done.has(m.name) }));
  };

  const withLock = async (fn) => {
    if (!(await store.lock())) throw new Error('Another migration run is in progress (could not get the lock). Try again in a minute.');
    try { return await fn(); } finally { await store.unlock().catch(() => {}); }
  };

  const up = async ({ to } = {}) => withLock(async () => {
    await store.ensureTable();
    let done = new Set(await store.applied());
    const migrations = await all();
    if (!done.has(BASELINE) && migrations.some((m) => m.name === BASELINE) && done.size === 0 && (await store.hasExistingSchema())) {
      await store.mark(BASELINE, 0); done.add(BASELINE);
      log(`${BASELINE}: this database already has its tables (built by sequelize.sync) - recorded as applied without running`);
    }
    const ran = [];
    for (const m of migrations) {
      if (done.has(m.name)) continue;
      log(`running ${m.name}${m.description ? ' - ' + m.description : ''}`);
      const t0 = Date.now();
      await m.up(ctx); // a throw stops here: this migration is not recorded, later ones do not run
      await store.mark(m.name, Date.now() - t0);
      ran.push(m.name);
      log(`done    ${m.name} (${Date.now() - t0} ms)`);
      if (to && m.name === to) break;
    }
    return ran;
  });

  const down = async () => withLock(async () => {
    const done = await store.applied();
    const last = done[done.length - 1];
    if (!last) return null;
    const m = (await all()).find((x) => x.name === last);
    if (!m) throw new Error(`${last} is recorded as applied but its file is missing`);
    if (typeof m.down !== 'function') throw new Error(`${last} cannot be reverted (no "down": the change is not reversible).`);
    log(`reverting ${last}`);
    await m.down(ctx);
    await store.unmark(last);
    return last;
  });

  return { status, up, down };
};

export const createMigrationFile = (dir, rawName, now = new Date()) => {
  const name = String(rawName || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (!name) throw new Error('give the migration a name: npm run migrate:create add_something');
  const files = listMigrationFiles(dir);
  const next = String((files.length ? Number(files[files.length - 1].slice(0, 4)) : 0) + 1).padStart(4, '0');
  const file = `${next}_${name}.js`;
  fs.writeFileSync(path.join(dir, file), `// ${file}\nexport const description = '${name.replace(/_/g, ' ')}';\n\n// Write it so that running it twice is harmless (check before you add / drop).\nexport const up = async ({ query, exec, log }) => {\n  // await exec('ALTER TABLE ...');\n};\n\n// Only if the change can really be undone:\n// export const down = async ({ exec }) => {};\n`, { flag: 'wx' });
  return file;
};
