#!/usr/bin/env bash
# Logs everyone out: deletes every session in Redis (sess:* and user-sessions:*), ADR-0005.
# Breach response step 1 (docs/security/security-and-data-protection.md). Parent links are not
# sessions; revoke those per student from the portal (Resend results link).
#   infra/scripts/revoke-all-sessions.sh            asks for confirmation
#   infra/scripts/revoke-all-sessions.sh --yes      no prompt
set -euo pipefail
cd "$(dirname "$0")/.."

compose=(docker compose -f docker-compose.prod.yml --env-file .env.production)

if [[ "${1:-}" != "--yes" ]]; then
  read -r -p "Log out every user (Admins, teachers, students)? Type yes: " answer
  [[ "$answer" == "yes" ]] || { echo "Cancelled."; exit 1; }
fi

# SCAN (not KEYS) so Redis is never blocked; UNLINK frees memory in the background.
# The script runs inside the redis container, so its variables expand there, not here.
# shellcheck disable=SC2016
"${compose[@]}" exec -T redis sh -c '
  set -e
  count=0
  for pattern in "sess:*" "user-sessions:*"; do
    for key in $(redis-cli -a "$REDIS_PASSWORD" --no-auth-warning --scan --pattern "$pattern"); do
      redis-cli -a "$REDIS_PASSWORD" --no-auth-warning unlink "$key" >/dev/null
      count=$((count + 1))
    done
  done
  echo "Deleted $count session keys."
'
echo "Done. Record this in the incident note (docs/ops/incidents/)."
