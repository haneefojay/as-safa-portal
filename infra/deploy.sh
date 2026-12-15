#!/usr/bin/env bash
# Deploy, with a health check and automatic rollback (BE-9.1, ADR-0015). Runs on the server, from
# a checkout of this repo, with infra/.env.production in place (docs/ops/deployment.md).
#
#   infra/deploy.sh sha-1a2b3c4      pull that image tag from GHCR and deploy it
#   infra/deploy.sh latest           the newest image built from main
#   infra/deploy.sh --build          build both images here from the checked-out commit
#   infra/deploy.sh --rollback       go back to the tag that was live before the last deploy
#   infra/deploy.sh --status         show the live and previous tags and container health
#
# Steps: pull (or build) → dump the database → start Postgres and Redis → prisma migrate deploy
# → start everything on the new tag → wait for /api/v1/health to report ok (worker included)
# → on failure, start the previous tag again. Migrations are not reversed by a rollback: they
# are written to be backward compatible, and the pre-deploy dump is there if one is not.
set -euo pipefail

cd "$(dirname "$0")"
INFRA_DIR=$(pwd)
ENV_FILE="$INFRA_DIR/.env.production"
STATE_DIR="$INFRA_DIR/.deploy"
HEALTH_TIMEOUT_SECONDS=${HEALTH_TIMEOUT_SECONDS:-120}
KEEP_DUMPS=3

compose() { docker compose -f "$INFRA_DIR/docker-compose.prod.yml" --env-file "$ENV_FILE" "$@"; }
log() { printf '%s  %s\n' "$(date +%H:%M:%S)" "$*"; }
die() { printf 'deploy: %s\n' "$*" >&2; exit 1; }

[[ -f "$ENV_FILE" ]] || die "missing $ENV_FILE (copy .env.production.example, chmod 600)"
if [[ "$(stat -c %a "$ENV_FILE")" != "600" ]]; then
  die "$ENV_FILE must have permissions 600 (chmod 600 $ENV_FILE)"
fi
mkdir -p "$STATE_DIR"
chmod 700 "$STATE_DIR"

current_tag() { cat "$STATE_DIR/current" 2>/dev/null || true; }
previous_tag() { cat "$STATE_DIR/previous" 2>/dev/null || true; }

# Healthy when the API says status "ok" (database, Redis and the worker heartbeat) and the web
# and Nginx containers pass their own health checks.
wait_healthy() {
  local deadline=$((SECONDS + HEALTH_TIMEOUT_SECONDS))
  while ((SECONDS < deadline)); do
    if compose exec -T api node -e "fetch('http://127.0.0.1:'+(process.env.API_PORT||4000)+'/api/v1/health').then(r=>r.json()).then(b=>process.exit(b.status==='ok'?0:1)).catch(()=>process.exit(1))" 2>/dev/null &&
      [[ "$(container_health web)" == "healthy" ]] &&
      [[ "$(container_health nginx)" == "healthy" ]]; then
      return 0
    fi
    sleep 3
  done
  return 1
}

container_health() {
  local id
  id=$(compose ps -q "$1" 2>/dev/null) || return 0
  [[ -n "$id" ]] || return 0
  docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$id"
}

load_env() {
  set -a
  # shellcheck source=/dev/null
  source "$ENV_FILE"
  set +a
}

images_present() {
  load_env
  docker image inspect "${API_IMAGE:?}:$1" "${WEB_IMAGE:?}:$1" >/dev/null 2>&1
}

start_tag() {
  local tag=$1
  log "Starting services on $tag"
  IMAGE_TAG="$tag" compose up -d --remove-orphans
}

predeploy_dump() {
  if [[ -z "$(compose ps -q postgres 2>/dev/null)" ]]; then
    log "No database running yet (first deploy): skipping the pre-deploy dump"
    return
  fi
  local file
  file="$STATE_DIR/predeploy-$(date +%Y%m%d-%H%M%S).dump"
  log "Dumping the database to $file"
  # POSTGRES_USER and POSTGRES_DB expand inside the postgres container, not here.
  # shellcheck disable=SC2016
  (umask 077 && compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' >"$file")
  # Keep only the newest few; the nightly backups (BE-9.2) are the real history.
  find "$STATE_DIR" -name 'predeploy-*.dump' -printf '%T@ %p\n' | sort -rn |
    tail -n +$((KEEP_DUMPS + 1)) | cut -d' ' -f2- | xargs -r rm -f
}

# rollback [tag]: start `tag` (default: the previous tag) and record it as live.
rollback() {
  local target=${1:-$(previous_tag)} live
  live=$(current_tag)
  [[ -n "$target" ]] || die "no previous tag recorded; nothing to roll back to"
  log "Rolling back to $target"
  if start_tag "$target" && wait_healthy; then
    # A manual rollback swaps live and previous; after a failed deploy, live never changed.
    if [[ -n "$live" && "$live" != "$target" ]]; then echo "$live" >"$STATE_DIR/previous"; fi
    echo "$target" >"$STATE_DIR/current"
    log "Rolled back to $target and healthy"
  else
    die "rollback to $target is not healthy either: check 'docker compose logs api worker web'"
  fi
}

status() {
  echo "live:     $(current_tag)"
  echo "previous: $(previous_tag)"
  compose ps
}

deploy() {
  local tag=$1 build=$2 started=$SECONDS
  local prev
  prev=$(current_tag)

  if [[ "$build" == "true" ]]; then
    tag="local-$(git -C "$INFRA_DIR/.." rev-parse --short HEAD)"
    load_env
    log "Building images $tag"
    docker build -f "$INFRA_DIR/../apps/api/Dockerfile" --build-arg APP_VERSION="$tag" \
      -t "${API_IMAGE:?}:$tag" "$INFRA_DIR/.."
    docker build -f "$INFRA_DIR/../apps/web/Dockerfile" --build-arg APP_VERSION="$tag" \
      --build-arg APP_ORIGIN="${APP_ORIGIN:?}" --build-arg NEXT_PUBLIC_APP_NAME="${NEXT_PUBLIC_APP_NAME:?}" \
      -t "${WEB_IMAGE:?}:$tag" "$INFRA_DIR/.."
  elif [[ "$tag" != "latest" ]] && images_present "$tag"; then
    log "Images $tag are already on this server (tags are immutable): not pulling"
  else
    log "Pulling images $tag"
    IMAGE_TAG="$tag" compose pull api web
  fi

  log "Building the backup image (infra/backup)"
  compose build --quiet backup

  predeploy_dump

  log "Starting Postgres and Redis"
  IMAGE_TAG="$tag" compose up -d --wait postgres redis

  log "Applying migrations (prisma migrate deploy)"
  IMAGE_TAG="$tag" compose run --rm migrate

  # `up` itself fails when a dependency never becomes healthy: treat that as a failed check.
  if start_tag "$tag" && log "Waiting for health (up to ${HEALTH_TIMEOUT_SECONDS}s)" && wait_healthy; then
    if [[ -n "$prev" && "$prev" != "$tag" ]]; then echo "$prev" >"$STATE_DIR/previous"; fi
    echo "$tag" >"$STATE_DIR/current"
    docker image prune -f >/dev/null
    log "Deployed $tag in $((SECONDS - started))s"
    return 0
  fi

  log "Health check failed for $tag"
  compose logs --tail 50 api worker web || true
  echo "$tag" >"$STATE_DIR/failed"
  if [[ -n "$prev" ]]; then
    rollback "$prev"
    die "deploy of $tag failed; rolled back to $prev"
  fi
  die "deploy of $tag failed and there is no previous tag to roll back to"
}

case "${1:-}" in
  --rollback) rollback ;;
  --status) status ;;
  --build) deploy "" true ;;
  "" | -h | --help) sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//' ;;
  -*) die "unknown option $1" ;;
  *) deploy "$1" false ;;
esac
