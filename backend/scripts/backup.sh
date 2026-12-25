#!/usr/bin/env bash
# TECH-007: nightly backup of the MySQL database and the uploaded files.
#   backend/scripts/backup.sh /var/backups/krishna          (cron: 30 2 * * * /path/backend/scripts/backup.sh /var/backups/krishna)
# Reads DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD from the environment or from backend/.env. Keeps the newest KEEP_DAYS (default 14) days.
# Needs mysqldump (MySQL client) and tar. For the Docker setup run it as:  docker compose exec -T db mysqldump ...  (see docs/DEPLOYMENT.md)
set -euo pipefail

DEST="${1:?usage: backup.sh <backup-folder>}"
KEEP_DAYS="${KEEP_DAYS:-14}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND="$(dirname "$HERE")"

if [ -f "$BACKEND/.env" ]; then set -a; . "$BACKEND/.env"; set +a; fi
: "${DB_NAME:?DB_NAME is not set}" "${DB_USER:?DB_USER is not set}" "${DB_PASSWORD:?DB_PASSWORD is not set}"
DB_HOST="${DB_HOST:-127.0.0.1}"; DB_PORT="${DB_PORT:-3306}"

STAMP="$(date +%Y%m%d-%H%M%S)"
mkdir -p "$DEST"
umask 077

# the password goes through a temporary option file, never on the command line (visible in ps)
CNF="$(mktemp)"; trap 'rm -f "$CNF"' EXIT
printf '[client]\nuser=%s\npassword=%s\nhost=%s\nport=%s\n' "$DB_USER" "$DB_PASSWORD" "$DB_HOST" "$DB_PORT" > "$CNF"

echo "database -> $DEST/db-$STAMP.sql.gz"
mysqldump --defaults-extra-file="$CNF" --single-transaction --routines --triggers --no-tablespaces "$DB_NAME" | gzip -9 > "$DEST/db-$STAMP.sql.gz"

echo "uploads  -> $DEST/uploads-$STAMP.tar.gz"
# the archive goes through stdout/stdin so a destination such as C:/backups is never read by tar as "host:file"
tar -czf - -C "$BACKEND" uploads > "$DEST/uploads-$STAMP.tar.gz"

# integrity check of what was just written
gzip -t "$DEST/db-$STAMP.sql.gz" && tar -tzf - < "$DEST/uploads-$STAMP.tar.gz" > /dev/null
echo "OK: both files are readable"

# keep only the newest KEEP_DAYS days
find "$DEST" -maxdepth 1 -type f \( -name 'db-*.sql.gz' -o -name 'uploads-*.tar.gz' \) -mtime +"$KEEP_DAYS" -delete
echo "old backups (> $KEEP_DAYS days) removed"
