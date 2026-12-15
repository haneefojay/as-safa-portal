#!/usr/bin/env bash
# Nightly backup (02:00 Africa/Lagos, crontab): database dump and storage tarball, encrypted with
# age as they are written (no plaintext copy touches the disk), kept 14 daily and 8 weekly on
# the server, and copied off-server with rclone. Run by hand: `backup.sh`.
set -euo pipefail
# shellcheck source-path=SCRIPTDIR source=lib.sh
source /usr/local/bin/lib.sh
require PGUSER PGPASSWORD PGDATABASE AGE_RECIPIENT RCLONE_REMOTE

started=$SECONDS
set_name="asafa-$(date +%Y-%m-%d_%H%M)"
mkdir -p "$DAILY_DIR" "$WEEKLY_DIR" "$STATUS_DIR"
chmod 700 "$BACKUP_DIR" "$DAILY_DIR" "$WEEKLY_DIR"
umask 077
trap 'rm -f "$DAILY_DIR/$set_name".*.partial' EXIT

log "Starting $set_name"
pg_isready -q -t 10 || die "the database is not reachable"

pg_dump -Fc | age -r "$AGE_RECIPIENT" >"$DAILY_DIR/$set_name.db.dump.age.partial" ||
  die "pg_dump failed"
tar -C "$STORAGE_DIR" -czf - . | age -r "$AGE_RECIPIENT" >"$DAILY_DIR/$set_name.storage.tar.gz.age.partial" ||
  die "storage tarball failed"
mv "$DAILY_DIR/$set_name.db.dump.age.partial" "$DAILY_DIR/$set_name.db.dump.age"
mv "$DAILY_DIR/$set_name.storage.tar.gz.age.partial" "$DAILY_DIR/$set_name.storage.tar.gz.age"

# The manifest lets the restore drill check what it restored against what was backed up.
# Counts and checksums only: no personal data, so it is not encrypted.
{
  echo "set $set_name"
  echo "created $(date -Iseconds)"
  echo "database $PGDATABASE"
  echo "storage_files $(find "$STORAGE_DIR" -type f | wc -l)"
  (cd "$DAILY_DIR" && sha256sum "$set_name.db.dump.age" "$set_name.storage.tar.gz.age" | sed 's/^/sha256 /')
  row_counts "$PGDATABASE" | sed 's/^/rows /'
} >"$DAILY_DIR/$set_name.manifest" || die "manifest failed"

# Sunday's set is also the weekly one (hard links: no extra space).
if [[ "$(date +%u)" == "7" ]]; then
  cp -l "$DAILY_DIR/$set_name".* "$WEEKLY_DIR/"
fi

prune() {
  local dir=$1 keep=$2 old
  for old in $(find "$dir" -maxdepth 1 -name 'asafa-*.manifest' -printf '%f\n' | sort -r | tail -n +$((keep + 1))); do
    rm -f "$dir/${old%.manifest}".*
  done
}
prune "$DAILY_DIR" "$KEEP_DAILY"
prune "$WEEKLY_DIR" "$KEEP_WEEKLY"

log "Copying off-server to $RCLONE_REMOTE"
# copy, not sync: a lost or emptied local volume must never delete the off-server copies.
rclone copy --immutable --stats 0 "$BACKUP_DIR/daily" "$RCLONE_REMOTE/daily" || die "rclone copy (daily) failed"
rclone copy --immutable --stats 0 "$BACKUP_DIR/weekly" "$RCLONE_REMOTE/weekly" || die "rclone copy (weekly) failed"
# Off-server retention: anything older than REMOTE_RETENTION_DAYS (default 90). Set provider-side
# versioning or object lock too if the storage account offers it.
rclone delete --min-age "${REMOTE_RETENTION_DAYS}d" "$RCLONE_REMOTE" || log "WARNING: remote pruning failed"

date +%s >"$STATUS_DIR/last-success"
size=$(du -ch "$DAILY_DIR/$set_name".*.age | tail -1 | cut -f1)
log "Done: $set_name ($size) in $((SECONDS - started))s"
