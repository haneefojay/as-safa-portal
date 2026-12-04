# Testing strategy and Definition of Done

Decision record: ADR-0017. This file is the practical guide and the shared Definition of Done that every roadmap phase points to.

## Test layers

| Layer | Tool | Where | What |
|---|---|---|---|
| Unit (shared) | Jest | `packages/shared/src/**/*.spec.ts` | Scoring, grading, ranking, phone, login-id, SMS segments, password rules |
| Unit (API) | Jest | `apps/api/src/**/*.spec.ts` | Services with mocked Prisma/Redis where logic is non-trivial; `PolicyService` exhaustively |
| API e2e | Jest + Supertest | `apps/api/test/**/*.e2e-spec.ts` | Real Postgres + Redis (`infra/docker-compose.test.yml`), real HTTP through all guards |
| Access matrix | Jest + Supertest | `apps/api/test/access-matrix.e2e-spec.ts` | Every protected endpoint × every role |
| Route scan | Jest | `apps/api/src/app.routes.spec.ts` | Fails if any route lacks `@Roles` or `@Public` |
| Renderers | Jest | `apps/api/src/modules/report-cards/render/*.spec.ts` | PDF builds from fixtures, page count, text extraction contains expected values |
| Web components | Vitest + Testing Library | `apps/web/src/**/*.test.tsx` | Components with logic only (ScoreGrid, SmsCostPreview, OneTimeSecret, forms) |
| E2E | Playwright | `apps/web/e2e/` | The 5 critical flows (ADR-0017) |

## Test data

- `apps/api/test/utils/`: `fixtures.ts` (small factory functions such as `createUser`, `createStudentUser`, `createTeacherUser`, `createSession({ current })`, `createClass`, `enroll`, `createTeachingAssignment`, `createClassTeacher`), `http.ts` (`login` returns a session cookie, `api(app, cookie)` an authenticated Supertest agent), `create-test-app.ts` and `reset-database.ts`. (Corrected 4 Dec 2026: the earlier `test/factories/` and `loginAs(role)` names were never built.)
- `apps/api/src/scripts/seed.ts` (school data in `seed-school.ts`, subjects and departments from `starter-catalogue.ts`): development seed with realistic data: one session (2026/2027) with First Term active, all classes from Nursery 1 to SS3, ~30 subjects, 3 departments, SS subject groups (Agric/Fishery), 12 teachers with assignments, ~120 students across classes, First Term results for two classes (added in BE-4, `seed-results.ts`): JSS2 complete with class teacher comments (ready to publish, one ABS), Primary 4 partly entered. Super Admin `superadmin` / password from env `SEED_SUPERADMIN_PASSWORD`.
- `apps/api/test/fixtures/imports/`: sample spreadsheets (valid, with errors, with duplicates, odd phone formats, Excel date serials). Replace with the school's anonymised sample when it arrives.
- Never use real student data in tests or seeds.

## Commands

```bash
pnpm test               # all unit tests
pnpm test:e2e           # API e2e (starts test containers if not running)
pnpm --filter @asafa/web test:pw   # Playwright (needs full stack up)
pnpm typecheck && pnpm lint
```

## Definition of Done (applies to every feature)

A feature (one sub-phase of the roadmap) is done when **all** of these are true:

**Behaviour**
- [ ] Every acceptance criterion in the roadmap sub-phase is met.
- [ ] Works at 360 px wide and on desktop (frontend).
- [ ] Loading, empty, error and success states exist (frontend).

**Security**
- [ ] Every new route declares `@Roles` or `@Public`; scope checks go through `PolicyService`.
- [ ] Access-matrix test updated for new endpoints.
- [ ] No secrets, tokens or full phone numbers in logs or list responses.
- [ ] State changes that the brief requires to be audited write an `AuditLog` row in the same transaction.

**Quality**
- [ ] Unit tests for logic; e2e tests for each endpoint's happy path and main failure paths (validation, 403/404, conflict/locked).
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e` pass locally and in CI.
- [ ] No `any` without a comment explaining why; no `// @ts-ignore`.
- [ ] Shared schemas used on both sides; no duplicate validation logic.

**Data**
- [ ] Prisma migration created and named (`pnpm --filter @asafa/api prisma migrate dev --name <what>`), reviewed for destructive changes.
- [ ] `docs/architecture/data-model.md` updated if the schema changed.
- [ ] Seed updated if the feature needs demo data.

**Docs**
- [ ] OpenAPI decorators present (summary, response types) for new endpoints.
- [ ] Roadmap checklist ticked; open questions touched are noted in `docs/decisions/open-questions.md`.
- [ ] New ADR if a cross-cutting decision was made.
- [ ] What was **not** tested is stated in the PR description.

## Definition of Done (phase level)

A phase is done when every sub-phase meets the feature DoD **and**:
- [ ] The phase's "Phase exit criteria" in the roadmap are demonstrated on a fresh `docker compose up` + seed.
- [ ] The matching frontend phase (see `docs/roadmap/roadmap-index.md`) can consume the endpoints without mocks.
- [ ] Haneef has reviewed the PR(s).
