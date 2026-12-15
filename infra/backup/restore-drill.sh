#!/usr/bin/env bash
# Restore drill (BE-9.2, ADR-0015). Fetches the newest backup set from the OFF-SERVER copy,
# checks its checksums, decrypts it, restores the database into a temporary database on the same
# Postgres server, compares every table's row count with the manifest written at backup time,
# checks the storage tarball's file count, then drops the temporary database. The live database
# is never touched. Prints a line for the drill log in docs/ops/backup-restore.md.
#
# The age private key is not kept on the server; mount it for the drill only:
#   dc run --rm -v /path/to/age-key.txt:/run/age-key.txt:ro -e AGE_IDENTITY_FILE=/run/age-key.txt \
#     backup restore-drill.sh [--local] [<set name>]
# --local uses the server's own copy instead of the off-server one (when the remote is down).
set -euo pipefail
# shellcheck source-path=SCRIPTDIR source=lib.sh
source /usr/local/bin/lib.sh
require PGUSER PGPASSWORD PGDATABASE RCLONE_REMOTE AGE_IDENTITY_FILE
[[ -r "$AGE_IDENTITY_FILE" ]] || die "cannot read AGE_IDENTITY_FILE ($AGE_IDENTITY_FILE)"

source_kind=remote
set_name=""
for arg in "$@"; do
  case "$arg" in
    --local) source_kind=local ;;
    *) set_name=$arg ;;
  esac
done

started=$SECONDS
work=$(mktemp -d /tmp/drill.XXXXXX)
drill_db="asafa_drill_$(date +%Y%m%d%H%M%S)"
cleanup() {
  rm -rf "$work"
  psql -d postgres -qAtX -c "DROP DATABASE IF EXISTS \"$drill_db\"" >/dev/null 2>&1 || true
}
trap cleanup EXIT

if [[ "$source_kind" == remote ]]; then
  if [[ -z "$set_name" ]]; then
    set_name=$(rclone lsf "$RCLONE_REMOTE/daily" --include 'asafa-*.manifest' | sort | tail -1 | sed 's/\.manifest$//')
  fi
  [[ -n "$set_name" ]] || die "no backup sets found at $RCLONE_REMOTE/daily"
  log "Fetching $set_name from $RCLONE_REMOTE"
  rclone copy --stats 0 --include "$set_name.*" "$RCLONE_REMOTE/daily" "$work" || die "rclone fetch failed"
else
  [[ -n "$set_name" ]] || set_name=$(newest_set "$DAILY_DIR")
  [[ -n "$set_name" ]] || die "no local backup sets in $DAILY_DIR"
  log "Using the local copy of $set_name"
  cp "$DAILY_DIR/$set_name".* "$work/"
fi
manifest="$work/$set_name.manifest"
[[ -f "$manifest" ]] || die "$set_name.manifest is missing"

log "Checking checksums"
(cd "$work" && grep '^sha256 ' "$manifest" | cut -d' ' -f2- | sha256sum -c --quiet) || die "checksum mismatch"

log "Restoring the database into $drill_db"
psql -d postgres -qAtX -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"$drill_db\"" || die "cannot create $drill_db"
age -d -i "$AGE_IDENTITY_FILE" "$work/$set_name.db.dump.age" |
  pg_restore --no-owner --no-acl --exit-on-error -d "$drill_db" || die "pg_restore failed"

log "Comparing row counts"
grep '^rows ' "$manifest" | cut -d' ' -f2- >"$work/expected"
row_counts "$drill_db" >"$work/actual"
if ! diff -u "$work/expected" "$work/actual" >"$work/diff"; then
  cat "$work/diff"
  die "row counts differ from the manifest"
fi
tables=$(wc -l <"$work/expected")
rows=$(awk '{ s += $2 } END { print s + 0 }' "$work/expected")

log "Checking the storage tarball"
expected_files=$(awk '$1 == "storage_files" { print $2 }' "$manifest")
actual_files=$(age -d -i "$AGE_IDENTITY_FILE" "$work/$set_name.storage.tar.gz.age" | tar -tzf - | grep -cv '/$' || true)
[[ "$actual_files" == "$expected_files" ]] || die "storage: $actual_files files, manifest says $expected_files"

duration=$((SECONDS - started))
log "PASS: $set_name from $source_kind, $tables tables, $rows rows, $actual_files files, ${duration}s"
echo
echo "Drill log row for docs/ops/backup-restore.md:"
echo "| $(date +%Y-%m-%d) | $set_name ($source_kind) | ${duration} s | Pass: $tables tables, $rows rows, $actual_files files | <name> |"
