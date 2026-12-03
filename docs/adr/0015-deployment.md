# ADR-0015: Deployment, backups and environments

- **Status:** Accepted
- **Date:** 2026-12-02
- **Deciders:** Haneef
- **Related:** brief §7, §8, §11; Q14

## Context

The school owns the VPS and domain. Handover must be clean. Backups must be tested. The VPS specs are not known yet.

## Decision

**Environments:** `local` (Docker Compose for Postgres and Redis; apps run with `pnpm dev`), `staging` (any small VPS Haneef controls, same compose file), `production` (school VPS).

**Production Compose services** (`infra/docker-compose.prod.yml`): `nginx`, `web` (Next.js standalone output), `api`, `worker` (same image as api, different command), `postgres` (16 or newer, volume), `redis` (AOF on, `maxmemory-policy noeviction`, password, not exposed), `backup` (cron container). All `restart: unless-stopped`, with memory limits and health checks. Only Nginx publishes ports (80, 443).

**Nginx:** `/` → web, `/api/` → api, `/r/` → web. TLS from Let's Encrypt (certbot container or host certbot with renewal timer). HSTS, gzip/brotli, `client_max_body_size 6m`, security headers (CSP set by Next.js), rate limit zone for `/api/v1/auth/login` and `/r/` as a second line behind the app limits.

**Migrations:** `prisma migrate deploy` runs as a one-off `api` container step in the deploy script before the new API starts. Never `migrate dev` in production.

**Deploy:** `infra/deploy.sh` on the VPS: `git pull` (or pull images from GHCR), build, migrate, `docker compose up -d`, health check `/api/v1/health`, roll back to the previous image tag if the health check fails.

**Backups**
- Nightly `pg_dump -Fc` at 02:00 Africa/Lagos, plus the uploads volume as a tarball.
- Retention: 14 daily, 8 weekly on the server.
- Off-server copy: `rclone` to the school's storage account (provider decided at handover; Backblaze B2 or similar is cheap). Encrypted with `age` before upload; the key goes into the handover pack.
- **Restore drill**: `infra/backup/restore-drill.sh` restores the latest dump into a temporary database and runs row-count checks. Run before go-live and record the result in `docs/ops/backup-restore.md`.

**Secrets:** `.env.production` on the server only, permissions 600, never committed. `.env.example` lists every variable with a comment.

**Monitoring (minimal):** container health checks, a daily disk-space check in the backup container, an uptime check from a free external monitor on `/api/v1/health`, and the Admin SMS log for SMS failures.

## Consequences

- Good: one command deploy; repeatable on any Ubuntu VPS; clean handover.
- Bad: one VPS is a single point of failure; acceptable for scope and stated in the handover pack.
- Follow-up: confirm VPS specs as early as possible. Minimum recommended: 2 vCPU, 4 GB RAM, 40 GB SSD, Ubuntu 24.04.
