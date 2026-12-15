#!/usr/bin/env bash
# Checks the settings, saves them for cron jobs (busybox crond gives jobs no environment), then
# runs the command (crond by default; or a script, for the drill and restores).
set -euo pipefail

missing=()
for name in POSTGRES_USER POSTGRES_PASSWORD POSTGRES_DB AGE_RECIPIENT RCLONE_REMOTE; do
  [[ -n "${!name:-}" ]] || missing+=("$name")
done
if ((${#missing[@]})); then
  echo "backup: missing settings in .env.production: ${missing[*]}" >&2
  exit 1
fi
[[ "$AGE_RECIPIENT" == age1* ]] || { echo "backup: AGE_RECIPIENT must be an age public key (age1...)" >&2; exit 1; }

umask 077
: >/run/backup.env
while IFS='=' read -r name _; do
  case "$name" in
    POSTGRES_* | PG* | AGE_* | RCLONE_* | BACKUP_* | KEEP_* | REMOTE_* | STORAGE_DIR | TZ | DISK_*)
      printf 'export %s=%q\n' "$name" "${!name}" >>/run/backup.env
      ;;
  esac
done < <(env)

mkdir -p "${BACKUP_DIR:-/backups}/.status"
[[ -f "${BACKUP_DIR:-/backups}/.status/started" ]] || date +%s >"${BACKUP_DIR:-/backups}/.status/started"
exec "$@"
