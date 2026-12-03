# ADR-0003: NestJS API, worker process and Prisma placement

- **Status:** Accepted
- **Date:** 2026-12-02
- **Deciders:** Haneef
- **Related:** brief §8

## Context

SMS sending, bulk PDF generation and data exports must not run inside HTTP requests. The VPS is small, so we want few processes. Prisma must live only in the API (brief §8).

## Decision

- `apps/api` has **two entrypoints** from one codebase:
  - `main.ts` starts the HTTP API (NestJS + Express adapter).
  - `worker.ts` starts a NestJS application context with BullMQ processors and **no HTTP server**.
  - Both are separate containers in Docker Compose, built from one image with different commands.
- **Module layout** (`src/modules/<name>/`): `controller`, `service`, `dto` (re-exports of shared Zod schemas), `policies` (authorization helpers), `processors` (worker only), and `*.spec.ts` tests. Cross-module calls go through exported services, never through another module's Prisma queries.
- Planned modules: `auth`, `users`, `admins`, `students`, `teachers`, `academics` (sessions, terms, classes, departments, subjects, groups), `enrollments`, `assignments`, `imports`, `results`, `report-cards`, `broadsheets`, `publishing`, `sms`, `announcements`, `parent-links`, `promotion`, `news`, `enquiries`, `settings`, `audit`, `exports`, `files`, `health`.
- **Prisma:** schema and client inside `apps/api` only. A `PrismaService` wraps the client. Version pinned exactly. Phase BE-0 does the first-hour check (clean build, one migration, one interactive transaction). If Prisma 7 fails with NestJS + pnpm, fall back to Prisma 6 and record it in this ADR's follow-up.
- **Jobs:** all enqueueing goes through a `JobQueue` service (`src/infra/queue/job-queue.service.ts`), never `new Queue()` in feature code. Queues: `sms`, `pdf`, `exports`, `maintenance`.
- **Config:** `@nestjs/config` with a Zod-validated environment schema. The app refuses to start on invalid config.
- **Logging:** `nestjs-pino`, JSON in production, request ID on every log line. Never log passwords, tokens, session IDs or full phone numbers (mask to `+234803****567`).

## Consequences

- Good: one build, one image; the worker can be restarted without touching the API.
- Bad: two processes share memory on the VPS; set container memory limits.
- Follow-up: BE-0 creates both entrypoints and a health check for each.

## Alternatives considered

- **Running jobs in the API process:** simpler but a slow PDF batch would block requests and a crash would take the API down.
