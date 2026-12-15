#!/usr/bin/env bash
# Full restore of a backup set into the LIVE database and storage (disaster recovery, a new
# server). Replaces what is there. Stop the app first and follow docs/ops/backup-restore.md:
#   dc stop nginx web api worker
#   dc run --rm -v /path/to/age-key.txt:/run/age-key.txt:ro -e AGE_IDENTITY_FILE=/run/age-key.txt \
#     -v asafa_storage:/restore-storage backup restore.sh <set name | latest> [--local] --yes
#   dc up -d   (or infra/deploy.sh <tag>)
set -euo pipefail
# shellcheck source-path=SCRIPTDIR source=lib.sh
source /usr/local/bin/lib.sh
require PGUSER PGPASSWORD PGDATABASE RCLONE_REMOTE AGE_IDENTITY_FILE
target_storage=${RESTORE_STORAGE_DIR:-/restore-storage}

set_name="" source_kind=remote confirmed=false
for arg in "$@"; do
  case "$arg" in
    --local) source_kind=local ;;
    --yes) confirmed=true ;;
    *) set_name=$arg ;;
  esac
done
[[ -n "$set_name" ]] || die "usage: restore.sh <set name | latest> [--local] --yes"
[[ "$confirmed" == true ]] || die "this replaces the live database and files: add --yes once the app is stopped"
[[ -d "$target_storage" ]] || die "mount the storage volume at $target_storage (-v asafa_storage:$target_storage)"

work=$(mktemp -d /tmp/restore.XXXXXX)
trap 'rm -rf "$work"' EXIT
if [[ "$source_kind" == remote ]]; then
  if [[ "$set_name" == latest ]]; then
    set_name=$(rclone lsf "$RCLONE_REMOTE/daily" --include 'asafa-*.manifest' | sort | tail -1 | sed 's/\.manifest$//')
  fi
  log "Fetching $set_name from $RCLONE_REMOTE"
  rclone copy --stats 0 --include "$set_name.*" "$RCLONE_REMOTE/daily" "$work" ||
    rclone copy --stats 0 --include "$set_name.*" "$RCLONE_REMOTE/weekly" "$work" || die "rclone fetch failed"
else
  [[ "$set_name" != latest ]] || set_name=$(newest_set "$DAILY_DIR")
  cp "$DAILY_DIR/$set_name".* "$work/" 2>/dev/null || cp "$WEEKLY_DIR/$set_name".* "$work/" ||
    die "no local set $set_name"
fi
[[ -f "$work/$set_name.manifest" ]] || die "set $set_name not found"
(cd "$work" && grep '^sha256 ' "$set_name.manifest" | cut -d' ' -f2- | sha256sum -c --quiet) || die "checksum mismatch"

log "Restoring the database $PGDATABASE from $set_name"
age -d -i "$AGE_IDENTITY_FILE" "$work/$set_name.db.dump.age" |
  pg_restore --clean --if-exists --no-owner --no-acl --exit-on-error -d "$PGDATABASE" || die "pg_restore failed"

log "Restoring files into the storage volume"
find "$target_storage" -mindepth 1 -delete
age -d -i "$AGE_IDENTITY_FILE" "$work/$set_name.storage.tar.gz.age" | tar -C "$target_storage" -xzf - ||
  die "storage restore failed"
# The app containers run as uid 1000 (node).
chown -R 1000:1000 "$target_storage"

log "Restored $set_name. Start the app (infra/deploy.sh <tag>) and log in to check."
