# Archived one-off scripts (TECH-003)

These files used to sit in the `backend/` root. They are debugging helpers, manual API checks, one-off data migrations and
broadcast scripts that were written once and are not part of the running application.

- Nothing in `server.js`, `package.json` or the app imports them.
- They were written for the backend root: their relative imports (`./models/index.js`, `./config/...`) need `../../` now.
- `broadcast_final.js`, `broadcast_v7.js` and `run_broadcast.js` do not parse (`node --check` fails: escaped template literals).
- `migrate_*.js` / `migrate-phonepe.js` were one-time schema changes; the schema is described by `models/` and the scripts in `scripts/`
  (`db001_*`, `db002_*`, `db005_*` are the maintained migrations).

Delete this folder when you are sure nobody needs them; git history keeps every file.
