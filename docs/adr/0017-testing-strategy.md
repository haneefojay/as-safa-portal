# ADR-0017: Testing strategy

- **Status:** Accepted
- **Date:** 2026-12-02
- **Deciders:** Haneef
- **Related:** `docs/testing/testing-strategy.md`

## Context

Four weeks, one developer, AI agents writing most code. Tests must catch the mistakes that hurt most (wrong scores, data leaks between users, duplicate SMS) without slowing delivery.

## Decision

- **Unit (Jest)**: pure logic in `packages/shared` (scoring, grading, ranking, phone normalisation, SMS segments, password rules) and API services with mocked dependencies. Target 90%+ line coverage on `packages/shared/src/scoring.ts`, `phone.ts`, `sms.ts`.
- **API e2e (Jest + Supertest)** against a real PostgreSQL and Redis from `infra/docker-compose.test.yml`. Each test file gets a clean database (truncate between tests). `FakeSmsProvider` replaces the real provider.
- **Access-matrix tests**: one e2e suite (`apps/api/test/access-matrix.e2e-spec.ts`) that calls every protected endpoint as each role (anonymous, student, other student, teacher, other teacher, admin, super admin) and asserts the expected status. A route-scan unit test fails if any route lacks `@Roles` or `@Public`.
- **Frontend**: component tests only where logic lives in the component (score entry grid, SMS cost preview) with Vitest + Testing Library.
- **Playwright** on 5 critical flows, run against the full Docker stack: (1) Admin creates a student → student first login → forced password change; (2) teacher enters scores for an assigned subject and cannot reach an unassigned one; (3) Admin publishes a class → SMS rows created → parent link shows results; (4) report card PDF downloads and has the right student; (5) bulk import of the sample spreadsheet with errors and re-upload.
- **CI** (GitHub Actions): lint, typecheck, unit and API e2e on every PR; Playwright on PRs labelled `e2e` and on `main`.

## Consequences

- Good: the dangerous failure modes are covered by fast tests.
- Bad: UI coverage is thin by design; manual UAT (`docs/handover/uat-checklist.md`) covers the rest.
