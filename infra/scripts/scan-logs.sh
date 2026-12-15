#!/usr/bin/env bash
# BE-9.4: look for secrets and personal data that must never be logged (AGENTS.md, security doc):
# passwords and hashes, session IDs, parent-link tokens, full phone numbers, API keys.
#
#   infra/scripts/scan-logs.sh                 # the production stack's container logs (last 7 days)
#   infra/scripts/scan-logs.sh api.log web.log # or the given files
#
# Prints each kind of leak with a count and up to 3 example lines (values masked), and exits 1
# if anything is found. Run it after a full demo run on staging, and after each release.
set -euo pipefail

cd "$(dirname "$0")/.."

# shellcheck disable=SC2016 # the patterns are regexes: a literal $ is meant
declare -A PATTERNS=(
  ['password in a payload']='"(current|new|confirm)?[Pp]assword"[[:space:]]*:[[:space:]]*"[^"*]'
  ['password hash']='\$argon2(id|i|d)\$'
  ['session cookie value']='asafa_sid=[A-Za-z0-9_-]{20,}'
  ['parent unlock cookie value']='asafa_plv=[A-Za-z0-9_-]{20,}'
  ['parent link token in a URL']='/r/[A-Za-z0-9_-]{22}([^A-Za-z0-9_-]|$)'
  ['parent link token in an API path']='/public/results/[A-Za-z0-9_-]{22}([^A-Za-z0-9_-]|$)'
  ['full phone number (E.164)']='\+234[789][01][0-9]{8}'
  ['full phone number (local)']='(^|[^0-9])0[789][01][0-9]{8}([^0-9]|$)'
  ['bearer token']='[Bb]earer[[:space:]]+[A-Za-z0-9._~+/-]{16,}'
  ['SMS webhook secret in a path']='/sms/webhook/[A-Za-z0-9_-]{16,}'
)

input=$(mktemp)
trap 'rm -f "$input"' EXIT

if (($# > 0)); then
  cat -- "$@" >"$input"
else
  compose=(docker compose -f docker-compose.prod.yml --env-file .env.production)
  "${compose[@]}" logs --no-color --no-log-prefix --since 168h api worker web nginx >"$input" 2>&1
fi

lines=$(wc -l <"$input")
found=0
for name in "${!PATTERNS[@]}"; do
  pattern=${PATTERNS[$name]}
  count=$(grep -cE -- "$pattern" "$input" || true)
  if ((count > 0)); then
    found=1
    echo "LEAK  $name: $count line(s)"
    # Mask long values so this output can itself be shared.
    grep -E -- "$pattern" "$input" | head -3 | cut -c1-200 |
      sed -E 's/[A-Za-z0-9_+/$=-]{16,}/[masked]/g; s/[0-9]{7,}/[digits]/g' |
      sed 's/^/      /'
  fi
done

if ((found)); then
  echo "Found secrets or personal data in $lines log lines. Fix the logging before go-live."
  exit 1
fi
echo "Clean: $lines log lines, no passwords, hashes, session IDs, link tokens or full phone numbers."
