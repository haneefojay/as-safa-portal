# BE-9: Hardening, deployment, backups and data export

- **Goal:** the system runs on the school's VPS over HTTPS, is backed up off-server with a tested restore, the school can export its data, and the handover pack is complete.
- **Target:** staging deploy by **16 Dec** (needed for the M2 demo on 18 Dec); production 22–28 Dec; sign-off 31 Dec.
- **Depends on:** everything, but BE-9.1 starts as soon as BE-4 is usable.
- **Read first:** ADR-0015, `docs/security/security-and-data-protection.md`, `docs/ops/`.
- **Open questions:** Q14 (domain and server access). **School dependency:** VPS access. Chase this early.
- **Pairs with:** FE-9.

---

## BE-9.1 Production images and staging deploy

**Do**
- Multi-stage Dockerfiles: `apps/api/Dockerfile` (builds api and worker; runs as non-root; `prisma migrate deploy` as a separate command), `apps/web/Dockerfile` (Next.js standalone, non-root).
- `infra/docker-compose.prod.yml`, `infra/nginx/` (site config, security headers, rate-limit zones, `/r/` no-referrer), certbot setup, `infra/deploy.sh` with health check and rollback to the previous image tag.
- GitHub Actions: build and push images to GHCR on `main` (tags: git SHA and `latest`).
- Deploy to a staging VPS with a sub-domain and seed data for the M2 demo.

**Done when:** staging URL works over HTTPS; `deploy.sh` redeploys in under 5 minutes; rollback tested once.

## BE-9.2 Backups and restore drill

**Do:** `infra/backup/` container: nightly `pg_dump -Fc` + storage tarball, `age` encryption, `rclone` off-server upload, retention pruning, disk-space check; `restore-drill.sh`.

**Done when:** a restore from an off-server copy into a fresh database passes row-count checks; result recorded in `docs/ops/backup-restore.md` with date and duration.

## BE-9.3 Data export

| Method | Path | Roles | Purpose |
|---|---|---|---|
| POST | `/exports/full` | ADMIN, SUPER_ADMIN | Starts a job → `{ jobId }` |
| GET | `/jobs/:jobId` / `/jobs/:jobId/download` | ADMIN, SUPER_ADMIN | Status and zip download (expires 24 h) |

**Jobs:** queue `exports`: zip of Excel files: students (with current class), teachers, classes and subjects, enrollments by session, results by term (one sheet per class), comments, publication history. No password hashes, tokens or SMS message bodies. Audit `export.downloaded`.

**Tests:** zip contains the expected files; no sensitive columns (assert header lists).

## BE-9.4 Security and performance review

**Checklist**
- [ ] Access-matrix suite covers every endpoint (compare route list to test list automatically).
- [ ] `pnpm audit` has no high or critical issues (or documented exceptions).
- [ ] Rate limits verified behind Nginx (correct client IP via `X-Forwarded-For`, trust proxy = 1).
- [ ] Headers checked with an online scanner on staging.
- [ ] Cookies `Secure` + `HttpOnly` + `SameSite=Lax` in production.
- [ ] Logs reviewed for leaked secrets after a full demo run.
- [ ] Load sanity: 50 concurrent parent-link requests and 20 teachers saving score sheets on the target VPS size, p95 < 800 ms.
- [ ] Redis: AOF on, `noeviction`, password, not exposed; Postgres not exposed.
- [ ] Server: SSH keys only, `ufw` allows 22/80/443, unattended-upgrades on.

## BE-9.5 Production go-live and handover

**Do:** deploy to the school's VPS and domain; create the real Super Admin; remove seed data; load the starter catalogue with `pnpm db:catalogue` (common subjects plus the Science, Business and Humanities departments, attached to no class); run the restore drill once more on production; fill in `docs/handover/` (credentials list delivered privately, not in the repo; runbooks; known limitations; support terms from brief §12).

**Done when:** UAT checklist signed off by the school (19–28 Dec), training delivered, sign-off on 31 Dec.
