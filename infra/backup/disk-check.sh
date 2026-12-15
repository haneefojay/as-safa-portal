#!/usr/bin/env bash
# Daily disk-space check (06:30 Africa/Lagos, ADR-0015 minimal monitoring). Warns at 80 % and
# marks the container unhealthy at 90 % of the disk that holds the backups (the server's disk).
set -euo pipefail
# shellcheck source-path=SCRIPTDIR source=lib.sh
source /usr/local/bin/lib.sh
warn=${DISK_WARN_PERCENT:-80}
fail=${DISK_FAIL_PERCENT:-90}
mkdir -p "$STATUS_DIR"

used=$(df -P "$BACKUP_DIR" | awk 'NR == 2 { gsub("%", "", $5); print $5 }')
if ((used >= fail)); then
  echo fail >"$STATUS_DIR/disk"
  log "ERROR: disk ${used}% full (limit ${fail}%). Free space: old Docker images (docker image prune -a), logs, or a bigger disk"
  exit 1
elif ((used >= warn)); then
  echo warn >"$STATUS_DIR/disk"
  log "WARNING: disk ${used}% full"
else
  echo ok >"$STATUS_DIR/disk"
  log "Disk ${used}% full"
fi
