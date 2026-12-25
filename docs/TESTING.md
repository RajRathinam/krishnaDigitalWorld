# Automated tests and CI (TECH-001)

## Run them
```
cd backend && npm test     # 54 tests, node:test, no database and no .env needed
cd admin   && npm test     # 3 tests (CSV formula injection)
cd admin   && npm run lint -- --quiet   # must show no errors
```
`backend/tests/setup.js` sets the few environment variables the code needs at import time (JWT secret, dummy DB settings) and does
not open a database connection: the tests replace the model calls they need. Add `TEST_VERBOSE=1` to see the application's log lines.

## What the backend tests protect
Each test belongs to an audit finding that was fixed; if one breaks, that finding is back.

| File | Covers |
|---|---|
| `tests/helpers.test.js` | shop time zone (LOG-020), secure random OTP / coupon codes (SEC-023), product price and stock rules (LOG-024), order status flow (LOG-008), shipping address and delivery area (LOG-012), profile field allow-list (SEC-014), CSV formula safety (SEC-024), tracking ids (SEC-013), ad counter de-duplication (SEC-019), cache (PERF-002), permissions (SEC-017), upload limit (FILE-008) |
| `tests/deploy.test.js` | `.env.example` is complete, default admin rules, Dockerfile / compose / PM2 file, `backup.sh` really backs up (stub mysqldump), **the real server.js start-up** (all modules load, JSON logs, clear error when the database is missing) |
| `tests/migrations.test.js` | migration runner (order, once each, failure stops the run, baseline for an existing database, lock, down, create) and the repository's own migrations (DB-003) |
| `tests/observability.test.js` | log redaction and format, console bridge, request ids, audit rows and which routes are audited, error reporting (TECH-005) |
| `tests/api.test.js` | login token handling, logout and revoke-all (SEC-010, SEC-011), strong JWT secret at start-up (SEC-012), upload content check and re-encoding (SEC-016), public tracking data (SEC-013), order status controller (LOG-008, LOG-021), every admin route has a permission (SEC-017), admin-only hard delete, no internal error text in production (SEC-015) |

## CI
`.github/workflows/ci.yml` runs on every push and pull request: backend tests (+ `npm audit`, reported only), admin lint + tests + build, web build
(web lint is reported only until its 45 remaining errors are cleaned). `secret-scan.yml` runs gitleaks.

## What is NOT covered yet
- No test talks to a real MySQL database. A larger set of checks (about 65 scripts that read the development database, reproduce each old bug
  next to the fix, and use rolled-back transactions) was written while fixing the audit findings; it lives outside the repository
  (`D:\krishna_audit_tmp\test_*.mjs`) because it needs the development database and copies of the old files. Turning those into CI jobs needs a MySQL service
  container and a seed script.
- No browser (Playwright) tests of checkout and no mobile (Detox / Maestro) smoke tests.
- No coverage measurement.
