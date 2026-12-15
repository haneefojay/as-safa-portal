#!/usr/bin/env bash
# Shared helpers for the backup scripts (BE-9.2). Sourced, not run.
# shellcheck disable=SC2034  # variables used by the scripts that source this file

# busybox crond starts jobs with an empty environment: entrypoint.sh saved it here.
if [[ -f /run/backup.env ]]; then
  # shellcheck source=/dev/null
  source /run/backup.env
fi

BACKUP_DIR=${BACKUP_DIR:-/backups}
STORAGE_DIR=${STORAGE_DIR:-/data/storage}
STATUS_DIR="$BACKUP_DIR/.status"
DAILY_DIR="$BACKUP_DIR/daily"
WEEKLY_DIR="$BACKUP_DIR/weekly"
KEEP_DAILY=${KEEP_DAILY:-14}
KEEP_WEEKLY=${KEEP_WEEKLY:-8}
REMOTE_RETENTION_DAYS=${REMOTE_RETENTION_DAYS:-90}

export PGHOST=${PGHOST:-postgres}
export PGPORT=${PGPORT:-5432}
export PGUSER=${PGUSER:-${POSTGRES_USER:-}}
export PGPASSWORD=${PGPASSWORD:-${POSTGRES_PASSWORD:-}}
export PGDATABASE=${PGDATABASE:-${POSTGRES_DB:-}}

log() { printf '%s backup: %s\n' "$(date '+%Y-%m-%d %H:%M:%S %Z')" "$*"; }
die() {
  log "ERROR: $*"
  mkdir -p "$STATUS_DIR"
  date +%s >"$STATUS_DIR/last-error"
  exit 1
}

require() {
  local name
  for name in "$@"; do
    [[ -n "${!name:-}" ]] || die "$name is not set"
  done
}

# "<table> <rows>" for every table in the public schema except Prisma's own, sorted by name.
# Table names come from the catalogue, never from input.
row_counts() {
  local db=$1 table
  psql -d "$db" -AtX -v ON_ERROR_STOP=1 \
    -c "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations' ORDER BY tablename" |
    while read -r table; do
      printf '%s %s\n' "$table" "$(psql -d "$db" -AtX -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM \"public\".\"${table//\"/\"\"}\"")"
    done
}

# Backup sets are named by time: asafa-2026-12-15_0200. Each has three files:
#   <set>.db.dump.age  <set>.storage.tar.gz.age  <set>.manifest
newest_set() { find "$1" -maxdepth 1 -name 'asafa-*.manifest' -printf '%f\n' 2>/dev/null | sort | tail -1 | sed 's/\.manifest$//'; }
