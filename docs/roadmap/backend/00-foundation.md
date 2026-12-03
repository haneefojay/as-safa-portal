# BE-0: Foundation

- **Goal:** a monorepo that builds, tests and runs locally with Postgres and Redis; the API and worker start; CI is green; one report card PDF renders from fixtures.
- **Target:** 3 Dec 2026 (one day). Nothing else starts until BE-0.1 to BE-0.4 are merged.
- **Depends on:** nothing.
- **Read first:** ADR-0002, ADR-0003, ADR-0004, ADR-0011, ADR-0017.
- **Pairs with:** FE-0.

---

## BE-0.1 Monorepo scaffold

**Do**
- Root: `package.json` (`packageManager` pinned), `pnpm-workspace.yaml`, `turbo.json`, `.nvmrc`, `.editorconfig`, `.gitignore`, `.env.example`, Prettier and ESLint flat config, `lefthook.yml`.
- `packages/tsconfig` (base, nest, next, library), `packages/eslint-config`.
- `packages/shared` with `src/index.ts` and these first modules (each with unit tests):
  - `roles.ts` (`Role` enum: SUPER_ADMIN, ADMIN, TEACHER, STUDENT)
  - `scoring.ts` (limits `{ test1: 20, test2: 20, exam: 60 }`, `computeTotal`, `isComplete`; grading and ranking come in BE-4)
  - `phone.ts` (`normaliseNigerianPhone(input): string | null` → E.164, `formatPhoneForDisplay`, `maskPhone`)
  - `login-id.ts` (`normaliseLoginId`, ADR-0006)
  - `errors.ts` (error code constants)
  - `pagination.ts` (Zod schema for `page`, `pageSize`, `q`, `sort`)
- Exact versions for every dependency (no `^`).

**Tests:** `phone.spec.ts` covers `08031234567`, `8031234567`, `2348031234567`, `+234 803 123 4567`, `0803-123-4567`, landline and foreign numbers rejected, empty string; `login-id.spec.ts`.

**Done when:** `pnpm install && pnpm build && pnpm test` pass from a clean clone.

## BE-0.2 API and worker skeleton

**Do**
- `apps/api` NestJS app with `main.ts` (HTTP) and `worker.ts` (application context, no HTTP).
- Config module with Zod env schema (`DATABASE_URL`, `REDIS_URL`, `APP_ORIGIN`, `API_PORT`, `CREDENTIALS_ENCRYPTION_KEY` (32 bytes, base64), `STORAGE_DIR`, `SMS_PROVIDER`, `SMS_SENDER_ID`, `SMS_RATE_PER_SECOND`, `SMS_WEBHOOK_SECRET`, `WEB_INTERNAL_URL`, `REVALIDATE_SECRET`, `ENABLE_API_DOCS`, `NODE_ENV`, `LOG_LEVEL`, `SEED_SUPERADMIN_PASSWORD`). No session secret is needed because session IDs are opaque random values (ADR-0005). Every variable is listed with a comment in `.env.example`. The app refuses to start on invalid config.
- `nestjs-pino` logging with request ID and redaction paths (`req.headers.cookie`, `*.password`, `*.token`, `*.passwordHash`).
- Global prefix `api/v1`, `AllExceptionsFilter` producing the ADR-0004 error shape, `ZodValidationPipe`, Helmet (API-relevant headers), `cookie-parser`, trust proxy (1 hop, Nginx).
- `@Public()` and `@Roles()` decorators defined (guards come in BE-1, but the route-scan test is created now and passes with only `/health`).
- `PrismaService`, `RedisService` (ioredis), `JobQueue` service with queues `sms`, `pdf`, `exports`, `maintenance` (BullMQ; `removeOnComplete: { age: 7 days, count: 1000 }`, `removeOnFail: { age: 30 days }`).
- `GET /api/v1/health` → `{ status, db, redis, version }` (`@Public`). Worker logs a heartbeat and exposes its health through a Redis key the API health check reads (`worker:heartbeat`, TTL 60 s).
- Swagger at `/api/v1/docs` when `ENABLE_API_DOCS=true`; `openapi.json` written on build.

**Endpoints**

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/health` | Public | Liveness + DB + Redis + worker heartbeat |

**Tests:** e2e `health.e2e-spec.ts`; unit test for exception filter mapping (Zod error → 400 with details, Prisma P2002 → 409, unknown → 500 without stack in body).

**Done when:** `pnpm dev` starts API, worker and web; `/api/v1/health` returns 200 with db and redis `ok`.

## BE-0.3 Database and Prisma first-hour check

**Do**
- Prisma in `apps/api/prisma`. Pin the exact version. Initial migration with `User` and `AuditLog` only (other tables arrive with their phases).
- Prove: clean build, `prisma migrate dev`, one interactive transaction (`prisma.$transaction(async tx => …)`) in a test.
- If Prisma 7 fails with NestJS + pnpm (client generation path, ESM issues), switch to Prisma 6 and record it in ADR-0003's follow-up.
- `infra/docker-compose.dev.yml`: Postgres 16, Redis 7 (AOF on, password), ports bound to `127.0.0.1`.
- `infra/docker-compose.test.yml`: separate Postgres and Redis on other ports, tmpfs volumes.
- Test helper `resetDatabase()` (truncate all tables except `_prisma_migrations`).

**Tests:** `prisma.e2e-spec.ts` runs a transaction that rolls back on error.

**Done when:** migration applies on an empty database; tests reset state between files.

## BE-0.4 CI

**Do:** `.github/workflows/ci.yml` on pull requests and `main`: checkout → pnpm setup with cache → install (frozen lockfile) → `lint` → `typecheck` → `test` → start services (Postgres, Redis as GitHub service containers) → `prisma migrate deploy` → `test:e2e`. Playwright job only on label `e2e` and on `main` (added in FE phases).

**Done when:** a PR shows green checks.

## BE-0.5 Report card PDF spike

**Do:** in `apps/api/src/modules/report-cards/render/`, a PDFKit renderer that takes a fixture view model (one student, 12 subjects, comment) and writes an A4 PDF with embedded fonts (Fraunces, Plus Jakarta Sans) and a placeholder crest. Script: `pnpm --filter @asafa/api pdf:spike` writes `tmp/report-card-spike.pdf`.

**Tests:** renderer unit test: buffer starts with `%PDF`, one page, extracted text contains the student name and a subject total.

**Done when:** Haneef has opened the PDF and it prints on A4 without clipping. This is the proof the brief asks for in the first days.

---

## Phase exit criteria

- Fresh clone → `pnpm i` → `docker compose -f infra/docker-compose.dev.yml up -d` → `pnpm db:migrate` → `pnpm dev` works in under 10 minutes following `README.md`.
- CI green. PDF spike approved.
