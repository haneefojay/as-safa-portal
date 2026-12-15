#!/usr/bin/env bash
# BE-9.4: checks the production stack's settings that keep data safe.
#
#   infra/scripts/check-compose.sh          # the compose file as rendered (works without a server)
#   infra/scripts/check-compose.sh --live   # also asks the running Redis and Postgres
#
# - Only Nginx publishes ports, and only 80 and 443; Postgres and Redis are never exposed.
# - Redis: password, append-only file, maxmemory-policy noeviction (BullMQ must not lose jobs).
# - Every long-running service restarts by itself and has a memory limit.
# - No service is privileged or shares the host network.
# Exits 1 on any failure.
set -euo pipefail

cd "$(dirname "$0")/.."

live=0
[[ ${1:-} == --live ]] && live=1

# Rendering needs an env file; outside the server, use the example's placeholder values.
cleanup=()
if [[ ! -f .env.production ]]; then
  cp .env.production.example .env.production
  cleanup+=(.env.production)
fi
trap 'rm -f "${cleanup[@]}"' EXIT

compose=(docker compose -f docker-compose.prod.yml --env-file .env.production)
config=$("${compose[@]}" config --format json)

python3 - "$config" <<'PY'
import json, sys

services = json.loads(sys.argv[1])["services"]
failures = []

def fail(message):
    failures.append(message)

for name, svc in services.items():
    ports = svc.get("ports") or []
    if name == "nginx":
        published = sorted(str(p.get("published")) for p in ports)
        if published != ["443", "80"]:
            fail(f"nginx publishes {published}, expected 80 and 443 only")
    elif ports:
        fail(f"{name} publishes ports {ports}; only nginx may")
    if svc.get("privileged"):
        fail(f"{name} is privileged")
    if svc.get("network_mode") == "host":
        fail(f"{name} uses the host network")
    if svc.get("restart") != "unless-stopped":
        fail(f"{name} restart is {svc.get('restart')!r}, expected 'unless-stopped'")
    limit = svc.get("deploy", {}).get("resources", {}).get("limits", {}).get("memory")
    if not limit:
        fail(f"{name} has no memory limit")

redis = services.get("redis", {})
command = redis.get("command") or []
args = dict(zip(command[1::2], command[2::2])) if command[:1] == ["redis-server"] else {}
if args.get("--appendonly") != "yes":
    fail("redis: append-only file is not on (--appendonly yes)")
if args.get("--maxmemory-policy") != "noeviction":
    fail("redis: maxmemory-policy is not noeviction")
if len(args.get("--requirepass", "")) < 16:
    fail("redis: no password, or one shorter than 16 characters")

for name in ("postgres", "redis"):
    if name not in services:
        fail(f"{name} service missing")

if failures:
    print("\n".join(f"FAIL  {f}" for f in failures))
    sys.exit(1)
print(f"OK    compose: {len(services)} services; only nginx on 80/443; Redis AOF, noeviction, password; restarts and memory limits set")
PY

if ((live)); then
  # shellcheck source=/dev/null
  source .env.production
  # Redis must refuse commands without the password, and report the settings above.
  anonymous=$("${compose[@]}" exec -T redis redis-cli PING 2>&1 || true)
  if [[ $anonymous == *PONG* ]]; then
    echo "FAIL  live: Redis answers without a password"
    exit 1
  fi
  settings=$("${compose[@]}" exec -T -e REDISCLI_AUTH="$REDIS_PASSWORD" redis \
    redis-cli CONFIG GET appendonly CONFIG GET maxmemory-policy | tr '\n' ' ')
  [[ $settings == *"appendonly yes"* && $settings == *"maxmemory-policy noeviction"* ]] || {
    echo "FAIL  live: Redis settings are: $settings"
    exit 1
  }
  # Nothing but Nginx may listen on the host for this project.
  exposed=$(docker ps --filter "label=com.docker.compose.project=asafa" --format '{{.Names}} {{.Ports}}' |
    grep -E -- '->' | grep -v -- '-nginx-' || true)
  if [[ -n $exposed ]]; then
    echo "FAIL  live: ports published by: $exposed"
    exit 1
  fi
  echo "OK    live: Redis needs its password, AOF and noeviction on; only Nginx has host ports"
fi
