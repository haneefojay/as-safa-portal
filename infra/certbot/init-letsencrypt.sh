#!/usr/bin/env bash
# First Let's Encrypt certificate for $DOMAIN (and $EXTRA_DOMAINS), run once on a new server.
# Nginx cannot start without a certificate, so: a throwaway self-signed one first, start Nginx,
# ask Let's Encrypt over the webroot, then reload Nginx. The certbot service renews afterwards.
#   infra/certbot/init-letsencrypt.sh            real certificate
#   infra/certbot/init-letsencrypt.sh --staging  Let's Encrypt staging (for testing; not trusted)
#   infra/certbot/init-letsencrypt.sh --self-signed-only  stop after the self-signed one (local smoke)
set -euo pipefail
cd "$(dirname "$0")/.."

env_file=.env.production
[[ -f "$env_file" ]] || { echo "Missing infra/$env_file (copy .env.production.example)." >&2; exit 1; }
set -a
# shellcheck source=/dev/null
source "$env_file"
set +a
: "${DOMAIN:?DOMAIN is not set}" "${LETSENCRYPT_EMAIL:?LETSENCRYPT_EMAIL is not set}"

compose=(docker compose -f docker-compose.prod.yml --env-file "$env_file")
mode="${1:-}"
live="/etc/letsencrypt/live/$DOMAIN"

echo "==> Self-signed placeholder for $DOMAIN"
"${compose[@]}" run --rm --no-deps --entrypoint sh certbot -c "
  set -e
  if [ -f '$live/fullchain.pem' ] && [ ! -f '$live/.placeholder' ]; then
    echo 'A real certificate already exists; nothing to do.'; exit 0
  fi
  mkdir -p '$live'
  openssl req -x509 -nodes -newkey rsa:2048 -days 2 \
    -keyout '$live/privkey.pem' -out '$live/fullchain.pem' -subj '/CN=$DOMAIN' 2>/dev/null
  touch '$live/.placeholder'
"
[[ "$mode" == "--self-signed-only" ]] && { echo "Self-signed certificate in place."; exit 0; }

echo "==> Starting Nginx"
"${compose[@]}" up -d nginx

domains=(-d "$DOMAIN")
for name in ${EXTRA_DOMAINS:-}; do domains+=(-d "$name"); done
staging=()
[[ "$mode" == "--staging" ]] && staging=(--staging)

echo "==> Requesting the Let's Encrypt certificate"
"${compose[@]}" run --rm --no-deps --entrypoint sh certbot -c "rm -rf '$live' '/etc/letsencrypt/archive/$DOMAIN' '/etc/letsencrypt/renewal/$DOMAIN.conf'"
"${compose[@]}" run --rm --no-deps certbot certonly --webroot -w /var/www/certbot \
  "${staging[@]}" --email "$LETSENCRYPT_EMAIL" --agree-tos --no-eff-email \
  --rsa-key-size 4096 --cert-name "$DOMAIN" "${domains[@]}"

echo "==> Reloading Nginx"
"${compose[@]}" exec nginx nginx -s reload
echo "Done: https://$DOMAIN"
