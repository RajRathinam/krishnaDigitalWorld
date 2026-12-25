#!/usr/bin/env node
/**
 * DB-003: database migrations.
 *   npm run migrate:status          what has run and what is pending (read-only)
 *   npm run migrate                 run every pending migration, in order
 *   npm run migrate -- --to 0004_add_constraints    run up to and including that one
 *   npm run migrate:down            revert the last migration (only where it is reversible)
 *   npm run migrate:create add_x    new empty migration file
 * Take a backup first (docs/DEPLOYMENT.md). Needs the same .env as the server.
 */
import 'dotenv/config';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRunner, createSequelizeStore, createMigrationFile } from '../utils/migrationRunner.js';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const [, , command = 'status', ...rest] = process.argv;

const main = async () => {
  if (command === 'create') { console.log('created migrations/' + createMigrationFile(dir, rest[0])); return; }

  const { default: sequelize } = await import('../config/database.js');
  sequelize.options.logging = false;
  const ctx = {
    query: (sql, replacements = []) => sequelize.query(sql, { replacements, type: 'SELECT' }),
    exec: (sql) => sequelize.query(sql, { type: 'RAW' }),
    sync: async () => { await import('../models/index.js'); await sequelize.sync({ alter: false, force: false }); },
    log: (m) => console.log('   ' + m),
  };
  const runner = createRunner({ store: createSequelizeStore(sequelize), dir, ctx, log: (m) => console.log(m) });
  try {
    if (command === 'status') {
      const rows = await runner.status();
      for (const r of rows) console.log(`${r.applied ? 'applied ' : 'PENDING '} ${r.name}${r.description ? '  - ' + r.description : ''}`);
      console.log(`\n${rows.filter((r) => !r.applied).length} pending, ${rows.filter((r) => r.applied).length} applied.`);
    } else if (command === 'up') {
      const toIdx = rest.indexOf('--to');
      const ran = await runner.up({ to: toIdx >= 0 ? rest[toIdx + 1] : undefined });
      console.log(ran.length ? `\n${ran.length} migration(s) applied.` : '\nNothing to do: the database is up to date.');
    } else if (command === 'down') {
      const r = await runner.down();
      console.log(r ? `\nreverted ${r}` : '\nNothing to revert.');
    } else {
      console.log('commands: status | up | down | create <name>');
      process.exitCode = 1;
    }
  } finally {
    await sequelize.close();
  }
};

main().catch((e) => { console.error('\nmigration failed:', e.message); process.exit(1); });
