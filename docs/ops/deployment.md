# Deployment runbook

Status: **stub**, completed in BE-9.1 and BE-9.5. Decision record: ADR-0015.

## Server requirements

- Ubuntu 24.04 LTS, minimum 2 vCPU, 4 GB RAM, 40 GB SSD (school-owned, brief §1).
- Docker Engine and the Compose plugin.
- DNS: `A` record for the domain (and `www`) pointing to the server.
- Firewall: 22 (SSH keys only), 80, 443.

## First deploy

1. TODO(BE-9.1): create deploy user, install Docker, clone repo / log in to GHCR.
2. TODO: create `.env.production` from `.env.example` (permissions 600).
3. TODO: obtain certificates (certbot).
4. TODO: `infra/deploy.sh`.
5. TODO: create the Super Admin (`pnpm --filter @asafa/api cli create-super-admin`).

## Routine deploy

TODO: `infra/deploy.sh` steps, health check, rollback.

## Useful commands

TODO: logs, restart a service, open a psql shell, revoke all sessions.
