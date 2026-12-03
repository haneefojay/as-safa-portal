# Architecture overview

Read this first if you are new to the codebase. Details and reasons are in the ADRs.

## System

```
             Phone / laptop browser
                      │ HTTPS
                ┌─────▼─────┐
                │   Nginx   │  TLS, gzip, rate-limit zones
                └──┬─────┬──┘
        / and /r/  │     │  /api/
            ┌──────▼─┐ ┌─▼────────┐        ┌──────────┐
            │  web   │ │   api    │◄──────►│ Postgres │
            │ Next.js│ │  NestJS  │        └──────────┘
            └───┬────┘ └──┬───────┘        ┌──────────┐
                │ server- │ enqueue ──────►│  Redis   │ sessions, rate limits,
                │ side    │                │          │ BullMQ, cache
                │ fetch   │                └────▲─────┘
                └────────►│                     │
                          │              ┌──────┴─────┐      ┌──────────────┐
                          │              │   worker   │─────►│ SMS provider │
                          │              │ (NestJS,   │      └──────────────┘
                          │              │  BullMQ)   │
                          │              └────────────┘
                   /data/storage volume (photos, branding, tmp PDFs)
```

- **web** (`apps/web`): website `(site)`, portal `(portal)`, login `(auth)`, parent page `/r/[token]`. Server components call the API over the internal network (`API_INTERNAL_URL`), forwarding the session cookie. Client components call `/api/v1` on the same origin.
- **api** (`apps/api`, `main.ts`): REST API. Owns Prisma and all business rules.
- **worker** (`apps/api`, `worker.ts`): BullMQ processors for `sms`, `pdf`, `exports`, `maintenance`.
- **shared** (`packages/shared`): Zod schemas, constants, pure functions (scoring, phone, SMS segments, permissions). Runs in browser and Node.

## Request lifecycle (API)

1. Nginx → Express → `RequestIdMiddleware` (sets `requestId`).
2. `SessionMiddleware` reads `asafa_sid`, loads the session from Redis, attaches `req.user` (or none).
3. Global guards in order: `CsrfGuard` (non-GET needs header + Origin), `AuthGuard` (unless `@Public`), `PasswordChangeGuard`, `RolesGuard`.
4. `ZodValidationPipe` validates body, params and query.
5. Controller → service → `PolicyService` scope checks → Prisma (transaction where state changes) → `AuditService` in the same transaction.
6. After commit: `JobQueue` enqueues jobs if needed.
7. `AllExceptionsFilter` maps errors to the standard error shape.

## Key flows

**Publish results (per class per term)**
```
Admin clicks Publish
 → POST /classes/:c/terms/:t/publish
   tx: check completeness → ResultPublication=PUBLISHED → ReportCardSnapshot rows
       → ParentLink tokens → SmsLog rows (PENDING) → AuditLog
   commit → JobQueue.enqueueSms(ids)
 worker: sms job → provider.send → SmsLog SENT/FAILED → (webhook) DELIVERED
 maintenance (every 5 min): re-enqueue stuck PENDING/QUEUED
Parent taps link → /r/:token (web, server-rendered) → GET /public/results/:token → snapshot
```

**First login**
```
POST /auth/login (loginId normalised) → session with mustChangePassword=true
 → web redirects to /change-password → POST /auth/change-password
 → all sessions deleted, new session issued → redirect to role dashboard
```

## Module map (apps/api/src/modules)

| Module | Owns | Phase |
|---|---|---|
| health | `/health` | BE-0 |
| auth | login, logout, me, change password, sessions, guards, PolicyService | BE-1 |
| users, admins, students, teachers | accounts and profiles, password reset, revoke | BE-1 |
| audit | AuditService, audit list | BE-1 |
| files | FileStorage, photo upload | BE-1 |
| academics | sessions, terms, classes, departments, subjects, class subjects, subject groups | BE-2 |
| enrollments | enrollments, SS subject selection | BE-2 |
| assignments | teaching assignments, class teachers, handover | BE-2 |
| imports | templates, staging, commit, credentials | BE-3 |
| results | score sheets, comments, completeness, grading bands | BE-4 |
| publishing | publish/unpublish, snapshots | BE-4 |
| report-cards, broadsheets | view models, PDF and Excel renderers | BE-5 |
| sms, parent-links, announcements | outbox, provider adapters, public results | BE-6 |
| promotion | decisions, rollover | BE-7 |
| news, enquiries | website content | BE-8 |
| settings, exports | school settings, data export | BE-4 / BE-9 |

## Where things go

| You are adding… | Put it in |
|---|---|
| A validation schema, enum or constant used by both apps | `packages/shared/src/` |
| A database table | `apps/api/prisma/schema.prisma` + a migration + update `docs/architecture/data-model.md` |
| A background job | a processor in the owning module + a method on `JobQueue` |
| A screen | `apps/web/src/app/(portal)/<role>/...` using components from `src/components/` |
| A decision that affects more than one module | a new ADR |
