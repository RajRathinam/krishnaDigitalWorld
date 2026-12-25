# Deploying and operating the backend (TECH-007)

## 1. What you need
Node 22 or Docker, MySQL 8, HTTPS in front of the API (nginx / a load balancer), a place for the uploaded files, a backup disk.

## 2. Configuration
`backend/.env.example` lists every variable the code reads (a test keeps it complete). Copy it to `backend/.env` and fill it in.
The ones the server **refuses to start without**: `JWT_SECRET` (32+ random characters) and the database settings. Set `NODE_ENV=production`.
Behind nginx or a load balancer set `TRUST_PROXY=1`, otherwise the per-IP rate limits see only the proxy.

## 3. Start
**Docker:** `cp backend/.env.example backend/.env`, edit it, create a `.env` next to `docker-compose.yml` with `DB_PASSWORD=` and `DB_ROOT_PASSWORD=`,
then `docker compose up -d --build`. The API listens on 5000, the database is not published, uploads and data live in volumes.
**PM2:** `cd backend && npm ci --omit=dev && pm2 start ecosystem.config.cjs --env production && pm2 save`.
Run ONE instance (rate-limit counters, the unpaid-order job and the birthday job live inside the process - PERF-011).
Health check: `GET /api/health` (used by the Docker HEALTHCHECK). Stopping sends SIGTERM: the server finishes running requests, closes the database and exits (10 s limit).

## 4. First start
- **Schema changes are migrations now** (`backend/migrations`, runner in `backend/utils/migrationRunner.js`, table `schema_migrations`).
  `cd backend && npm run migrate:status` shows what is pending (read-only); `npm run migrate` runs the pending ones in order (take a backup first);
  `npm run migrate:down` reverts the last one when it is reversible; `npm run migrate:create add_something` makes a new file.
  A NEW empty database: `npm run migrate` creates all tables (0001_baseline). An EXISTING database (built by the old start-up sync) is recognised and 0001 is recorded as done.
  The audit's one-time scripts are migrations 0002-0005: user foreign keys (DB-001), duplicate indexes (DB-002), unique/foreign-key constraints (DB-005), indexes (PERF-008).
  **0004 stops and lists the old rows that block it** (duplicate offline-claim bill numbers, claims that point at deleted gifts): clean or fix those rows, run `npm run migrate` again;
  what was already added is skipped, and 0005 waits behind it. The same dry-run scripts still exist in `backend/scripts/db0*.js` if you prefer to look first.
- Once the migrations have run on a database, set `DB_SYNC=false` so the server no longer creates tables by itself at start-up (the default `true` keeps the old behaviour:
  it only creates what is missing and never alters or drops anything).
- The first admin: set `DEFAULT_ADMIN_PHONE` to **your own** mobile number before the first start. It is used only when the database has **no admin at all**.
  Log in with that number by OTP, then remove the variable.

## 5. Backups (do this before anything else goes live)
`backend/scripts/backup.sh /var/backups/krishna` writes `db-<time>.sql.gz` (mysqldump, consistent snapshot) and `uploads-<time>.tar.gz`, checks both files,
and deletes copies older than 14 days (`KEEP_DAYS`). Schedule it: `30 2 * * *  /path/to/backend/scripts/backup.sh /var/backups/krishna`.
Copy the folder to a second place (another disk or cloud bucket): a backup on the same disk does not survive a dead disk.
With Docker: `docker compose exec -T db sh -c 'mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" --single-transaction "$MYSQL_DATABASE"' | gzip > db.sql.gz`
and `docker run --rm -v krishnadigitalworld_uploads:/u -v "$PWD":/b busybox tar czf /b/uploads.tar.gz -C /u .` (the volume name depends on your folder name).

## 6. Restore drill (do it once on a spare machine BEFORE you need it)
1. New empty MySQL: `CREATE DATABASE krishna_digital; CREATE USER ...; GRANT ALL ON krishna_digital.* ...;`
2. `gunzip -c db-<time>.sql.gz | mysql -u<user> -p krishna_digital`
3. `tar -xzf uploads-<time>.tar.gz -C backend/` (creates `backend/uploads`).
4. Start the API against it, open the admin panel, check the newest order, a product image and a customer.
5. Note how long it took and write it next to the schedule. A backup that was never restored is only a hope.

## 7. Updating
`git pull`, `npm ci --omit=dev` (or `docker compose up -d --build`), **`npm run migrate`**, restart. Check the notes of each audit fix
(`docs/ECOMMERCE_FULL_SYSTEM_AUDIT.xlsx`, sheet "Complete Findings", column "Fix Notes") for steps you must run yourself.

## 8. Logs, errors and the audit trail (TECH-005)
- **Logs** are one JSON object per line in production (`LOG_FORMAT=json`; `pretty` in development), level from `LOG_LEVEL`. Passwords, tokens, OTPs,
  e-mail addresses and phone numbers are masked before anything is written. Every request has an id (`X-Request-Id` response header, `requestId` in each
  line): when a customer reports a failed order, ask for the time, find the request line, then search for its id to see everything that happened.
  With Docker: `docker compose logs -f api`; with PM2: `pm2 logs krishna-api` (files in `backend/logs`, rotate them with `pm2 install pm2-logrotate`).
- **Uptime monitoring:** point UptimeRobot / any monitor at `GET /api/ready` (200 only when the database answers; 503 otherwise). `GET /api/health` only says the process is up.
- **Error tracking:** unexpected errors are logged with the stack. To also send them to Sentry: `npm install @sentry/node` in `backend/` and set `SENTRY_DSN`.
- **Audit trail:** who changed a role or status, an order status, a refund, a coupon, a setting, a product ... is written to the table `audit_logs`
  (created automatically at the next start). Admins read it at `GET /api/admin/audit-logs?actorId=&action=order.&entity=Order&from=&to=&page=` (admin only).
  Keep it: it is the record of what each subadmin did.
