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

**Checklist** (15 Dec 2026: ticked items verified without the server; the rest have their script ready and wait for it)
- [x] Access-matrix suite covers every endpoint (compare route list to test list automatically). `access-matrix.e2e-spec.ts` compares the matrix with the route scan both ways.
- [x] `pnpm audit` has no high or critical issues (or documented exceptions). One fixed by an override, one accepted: `docs/security/audit-exceptions.md`. CI gates on it.
- [x] Rate limits verified behind Nginx (correct client IP via `X-Forwarded-For`, trust proxy = 1). `production-hardening.e2e-spec.ts`, plus the BE-9.1 rehearsal through Nginx.
- [ ] Headers checked with an online scanner on staging. *Server needed.* The headers themselves (CSP added, ADR-0022) are checked by `e2e/security-headers.spec.ts` and were checked through Nginx locally.
- [x] Cookies `Secure` + `HttpOnly` + `SameSite=Lax` in production (`production-hardening.e2e-spec.ts`, and through Nginx locally).
- [x] Logs reviewed for leaked secrets after a full demo run. `infra/scripts/scan-logs.sh` was run on the Playwright run's API and worker logs and on the local production stack's logs; all clean. **Run again on staging.**
- [ ] Load sanity: 50 concurrent parent-link requests and 20 teachers saving score sheets on the target VPS size, p95 < 800 ms. *Server needed.* `infra/load/` passed on a local 4-CPU baseline (parent page p95 770 ms with both loads together).
- [x] Redis: AOF on, `noeviction`, password, not exposed; Postgres not exposed. `infra/scripts/check-compose.sh` (in CI; `--live` passed on the local stack). **Run `--live` on the server.**
- [ ] Server: SSH keys only, `ufw` allows 22/80/443, unattended-upgrades on. *Server needed.* `infra/scripts/harden-server.sh setup` / `check`.

## BE-9.5 Production go-live and handover

**Do:** deploy to the school's VPS and domain; create the real Super Admin; remove seed data; load the starter catalogue with `pnpm db:catalogue` (common subjects plus the Science, Business and Humanities departments, attached to no class); run the restore drill once more on production; fill in `docs/handover/` (credentials list delivered privately, not in the repo; runbooks; known limitations; support terms from brief §12).

**Done when:** UAT checklist signed off by the school (19–28 Dec), training delivered, sign-off on 31 Dec.
