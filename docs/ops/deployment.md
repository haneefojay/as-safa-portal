# Deployment runbook

Decision record: ADR-0015. Built in BE-9.1 (15 Dec 2026). Everything below works on any Ubuntu 24.04 VPS. It was rehearsed end to end on a local Docker host with a self-signed certificate (see "Rehearsal" at the end); the staging server and the school's server are not set up yet (Q14).

## What runs where

| Service | Image | Notes |
|---|---|---|
| `nginx` | `nginx:1.29.3-alpine` | Only service with published ports (80, 443). TLS, security headers, `/api/` → api, everything else → web, rate limits behind the app's own |
| `certbot` | `certbot/certbot` | Renews the Let's Encrypt certificate (tries twice a day); Nginx reloads every 6 hours |
| `web` | `ghcr.io/haneefojay/as-safa-portal-web` | Next.js standalone, non-root |
| `api` | `ghcr.io/haneefojay/as-safa-portal-api` | NestJS API, non-root |
| `worker` | same image as `api` | BullMQ jobs (SMS, PDFs, exports, maintenance) |
| `migrate` | same image as `api` | One-off `prisma migrate deploy`, run by `deploy.sh` |
| `postgres` | `postgres:16.11-alpine` | Volume `postgres-data`; not exposed |
| `redis` | `redis:7.4.7-alpine` | AOF, `noeviction`, password; not exposed |
| `backup` | `asafa-backup:local`, built on the server from `infra/backup` | Nightly encrypted backups and off-server copy, disk check, restore drill (`docs/ops/backup-restore.md`) |

Files: `infra/docker-compose.prod.yml`, `infra/nginx/`, `infra/deploy.sh`, `infra/certbot/init-letsencrypt.sh`, `infra/.env.production.example`. Images are built by `.github/workflows/images.yml` on every push to `main` and tagged `sha-<7 chars>` and `latest`.

## Server requirements

- Ubuntu 24.04 LTS, minimum 2 vCPU, 4 GB RAM, 40 GB SSD (school-owned, brief §1). The containers' memory limits add up to about 3.5 GB.
- Docker Engine and the Compose plugin (v2.24 or newer).
- DNS: an `A` record for the domain (and `www` if wanted) pointing to the server, set before the certificate step.
- Firewall: 22 (SSH keys only), 80, 443.

## First deploy (server day)

Run as a non-root deploy user in the `docker` group. Step 1 creates that user.

1. **Harden the server and install Docker** (BE-9.4), from your own computer, as root on the new server:
   `scp infra/scripts/harden-server.sh root@<server>: && ssh root@<server> bash harden-server.sh setup --user deploy`.
   It installs security updates and switches on unattended-upgrades. It creates the `deploy` user (in the `docker` group, with root's SSH keys) and installs Docker Engine and the compose plugin. It sets SSH to keys only, allows only 22, 80 and 443 through ufw, and adds 2 GB of swap.
   Keep that SSH session open, check `ssh deploy@<server>` works from a second terminal, then run `sudo bash harden-server.sh check`: every line must say `OK`.
2. **Get the code** (for the compose file, Nginx config and scripts): `git clone https://github.com/haneefojay/as-safa-portal.git ~/as-safa-portal && cd ~/as-safa-portal`.
3. **Registry access.** If the GHCR packages are private, create a GitHub token with `read:packages` only and run `echo <token> | docker login ghcr.io -u <github user> --password-stdin`. (Or skip GHCR and build on the server with `infra/deploy.sh --build`.)
4. **Settings.** `cp infra/.env.production.example infra/.env.production && chmod 600 infra/.env.production`, then fill in every `CHANGE-ME`. Generate secrets on the server (`openssl rand -hex 32`). `APP_ORIGIN` must be `https://<DOMAIN>`.
5. **Certificate.** With DNS pointing at the server: `infra/certbot/init-letsencrypt.sh --staging` first (Let's Encrypt's test CA, no rate limits), check the site loads with a certificate warning, then `infra/certbot/init-letsencrypt.sh` for the real certificate.
6. **Deploy.** `infra/deploy.sh sha-<commit>` (or `latest`). It pulls the images, dumps the database (skipped on the first run), runs the migrations, starts everything and waits for `/api/v1/health` to report `ok`.
7. **Super Admin** (production only; never seed production):
   `docker compose -f infra/docker-compose.prod.yml --env-file infra/.env.production run --rm api node dist/scripts/create-super-admin.js <username> "<Full name>"`.
   It prints a 6-character password once; give it to the person privately. They change it at first login.
8. **Starter catalogue** (subjects and departments, attached to no class):
   `docker compose -f infra/docker-compose.prod.yml --env-file infra/.env.production run --rm api node dist/scripts/catalogue.js`.
9. Backups, the restore drill and the uptime monitor: `docs/ops/backup-restore.md` (BE-9.2) and the go-live checklist in `docs/handover/` (BE-9.5).
10. **Security checks** (BE-9.4; staging first, then production):
    - `infra/scripts/check-compose.sh --live`: only Nginx has host ports; Redis needs its password and has AOF and noeviction on.
    - Headers: scan `https://<DOMAIN>/` and `https://<DOMAIN>/login` with an online scanner (for example securityheaders.com and the Mozilla HTTP Observatory) and record the grades in the BE-9.4 PR.
    - After a full demo run on staging: `infra/scripts/scan-logs.sh` must print `Clean`.
    - Load on staging (same VPS size as production): `infra/load/README.md`. Record the row there.

### Staging (demo server)

The same as above with a sub-domain, plus seed data instead of steps 7 and 8:

```bash
docker compose -f infra/docker-compose.prod.yml --env-file infra/.env.production \
  run --rm -e SEED_SUPERADMIN_PASSWORD='<demo password>' api node dist/scripts/seed.js
```

Seeded teachers and students share the demo password (development seed, no real students). Staging should build its own images (`infra/deploy.sh --build`), because the GHCR web image has the production origin baked in (see `images.yml`).

## Routine deploy

```bash
cd ~/as-safa-portal && git pull          # compose file, Nginx config and scripts
infra/deploy.sh sha-1a2b3c4              # the commit's image tag from the Images workflow
```

The live tag is in `infra/.deploy/current`, the one before it in `infra/.deploy/previous`. Each deploy keeps a database dump in `infra/.deploy/predeploy-*.dump` (newest 3, mode 600).

If the new version does not become healthy within 2 minutes, `deploy.sh` starts the previous tag again and exits with an error; the failed tag is written to `infra/.deploy/failed`. **Migrations are not undone by a rollback.** Write migrations so the previous version still runs on the new schema (add columns as nullable, drop columns one release later). If one cannot be, restore the pre-deploy dump (`docs/ops/backup-restore.md`).

Manual rollback: `infra/deploy.sh --rollback`. Status: `infra/deploy.sh --status`.

## Useful commands

All from the repo root; `dc` stands for `docker compose -f infra/docker-compose.prod.yml --env-file infra/.env.production`.

| Task | Command |
|---|---|
| Container status and health | `dc ps` |
| Follow logs | `dc logs -f --tail 100 api worker web nginx` |
| Restart one service | `dc restart worker` |
| psql shell | `dc exec postgres sh -c 'psql -U "$POSTGRES_USER" "$POSTGRES_DB"'` |
| Redis shell | `dc exec redis sh -c 'redis-cli -a "$REDIS_PASSWORD" --no-auth-warning'` |
| Health | `curl -s https://<domain>/api/v1/health` |
| Log everyone out (breach response) | `infra/scripts/revoke-all-sessions.sh` |
| New Super Admin when one exists | add `--additional` to the `create-super-admin` command |
| Renew the certificate now | `dc run --rm certbot renew --webroot -w /var/www/certbot && dc exec nginx nginx -s reload` |

Logs: Docker's `json-file` driver, 5 × 10 MB per container. Nginx writes `[token]` instead of parent-link tokens and `[secret]` instead of the SMS webhook secret.

## Rehearsal (15 Dec 2026, local Docker host, no server)

| Check | Result |
|---|---|
| Both images build; run as non-root; argon2, sharp and the Prisma CLI load | Pass |
| `deploy.sh` first run on an empty database: migrations, all services healthy | Pass, 60 s with images already present (pull time on the VPS not measured) |
| HTTP → HTTPS redirect, HSTS and other headers, `/r/` no-referrer / noindex / no-store | Pass (self-signed certificate) |
| Session cookie `HttpOnly; Secure; SameSite=Lax` behind Nginx | Pass |
| Parent-link token and webhook secret masked in Nginx logs | Pass |
| App rate limit answers before Nginx's flood limits | Pass |
| Seed for a demo; `create-super-admin` refuses a second Super Admin | Pass |
| Broken image → automatic rollback to the previous tag, healthy | Pass, 16 s |
| Real Let's Encrypt certificate, GHCR pull, timing on the VPS | **Not tested: needs the server (Q14)** |
