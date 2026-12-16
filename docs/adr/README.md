# Architecture Decision Records

An ADR records one architectural decision: the context, what we chose, and what it costs us. ADRs are how agents learn *why* the code looks the way it does.

## When to write one

Write an ADR when a decision:
- is hard or expensive to reverse (data model, auth, queues, deployment),
- picks one library or pattern over another for the whole codebase,
- builds on a working default for an open question (`docs/decisions/open-questions.md`), or
- deviates from an existing ADR.

Do **not** write one for local implementation choices inside a single module.

## How

1. Copy `0000-template.md` to `NNNN-short-title.md` with the next free number. Or run `/adr <title>` in Claude Code.
2. Status starts as `Proposed`. Haneef changes it to `Accepted`.
3. Never edit the decision of an `Accepted` ADR. Write a new ADR that supersedes it, and set the old one to `Superseded by ADR-NNNN`.
4. Add it to the index below in the same commit.

Statuses: `Proposed` · `Accepted` · `Proposed (working default)` (built on, waiting for the school's answer) · `Superseded by ADR-NNNN` · `Deprecated`.

## Index

| ADR | Title | Status |
|---|---|---|
| [0001](0001-record-architecture-decisions.md) | Record architecture decisions | Accepted |
| [0002](0002-monorepo-and-tooling.md) | Monorepo layout and tooling | Accepted |
| [0003](0003-api-and-worker.md) | NestJS API, worker process and Prisma placement | Accepted |
| [0004](0004-api-conventions.md) | API conventions: REST, validation, errors, pagination | Accepted |
| [0005](0005-sessions-and-authentication.md) | Server-side sessions and authentication | Accepted (per-IP limit amended by ADR-0019) |
| [0006](0006-login-identifiers.md) | Login identifiers per role | Accepted |
| [0007](0007-authorization-model.md) | Authorization: roles plus assignment scope | Accepted |
| [0008](0008-academic-data-model.md) | Academic data model and history | Proposed (working default) |
| [0009](0009-audit-log.md) | Audit log | Accepted |
| [0010](0010-results-lifecycle-and-scoring.md) | Results lifecycle, scoring, grading and positions | Proposed (working default) (republish SMS rule superseded by ADR-0020) |
| [0011](0011-pdf-generation.md) | PDF generation with PDFKit | Accepted |
| [0012](0012-excel-import.md) | Excel import: stage, validate, preview, commit | Accepted |
| [0013](0013-sms-outbox.md) | SMS outbox, queue and provider adapter | Accepted |
| [0014](0014-parent-results-links.md) | Parent results links | Proposed (working default) (republish link rotation narrowed by ADR-0020) |
| [0015](0015-deployment.md) | Deployment, backups and environments | Accepted |
| [0016](0016-frontend-stack.md) | Frontend stack and UI foundation | Accepted |
| [0017](0017-testing-strategy.md) | Testing strategy | Accepted |
| [0018](0018-file-storage.md) | File storage for photos, logos and generated files | Accepted |
| [0019](0019-login-ip-limit-counts-failures.md) | Login IP limit counts failed attempts only | Accepted |
| [0020](0020-republish-texts-changed-results-only.md) | Republishing texts only the parents of students whose results changed | Accepted |
| [0021](0021-report-card-signatures.md) | Report card signatures and the class-level publish gate | Accepted |
| [0022](0022-content-security-policy.md) | Content-Security-Policy for the web app | Proposed (BE-9.4) |
| [0023](0023-student-photos-on-report-cards.md) | Student photos on report cards | Accepted |
| [0024](0024-permanent-student-delete.md) | Permanently deleting a student record added by mistake | Proposed |
| [0025](0025-delete-unused-classes-and-departments.md) | Deleting a class or department added by mistake | Proposed |
