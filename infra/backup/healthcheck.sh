#!/usr/bin/env bash
# Docker health: unhealthy when the disk check failed, the last backup failed, or no backup has
# succeeded in 26 hours (after the first day).
set -uo pipefail
# shellcheck source-path=SCRIPTDIR source=lib.sh
source /usr/local/bin/lib.sh
now=$(date +%s)
started=$(cat "$STATUS_DIR/started" 2>/dev/null || echo "$now")
success=$(cat "$STATUS_DIR/last-success" 2>/dev/null || echo 0)
error=$(cat "$STATUS_DIR/last-error" 2>/dev/null || echo 0)

[[ "$(cat "$STATUS_DIR/disk" 2>/dev/null || echo ok)" != "fail" ]] || { echo "disk full"; exit 1; }
((error <= success)) || { echo "last backup failed"; exit 1; }
if ((now - started > 26 * 3600 && now - success > 26 * 3600)); then
  echo "no successful backup in 26 hours"
  exit 1
fi
echo ok
