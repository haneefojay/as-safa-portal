# ADR-0004: API conventions

- **Status:** Accepted
- **Date:** 2026-12-02
- **Deciders:** Haneef

## Context

Backend and frontend phases are built by different agent sessions. They need one contract style.

## Decision

**Routing**
- REST over JSON. Global prefix `/api/v1`. Nginx forwards `/api` to the API container unchanged.
- Resource names are plural kebab-case: `/api/v1/teaching-assignments`.
- Actions that are not CRUD use a verb sub-resource with `POST`: `/students/:id/reset-password`, `/classes/:classId/terms/:termId/publish`.
- Public (no login) routes live under `/api/v1/public/...`. Everything else requires a session.

**Validation**
- Request and response schemas are Zod schemas in `packages/shared/src/schemas/`. The API validates with a global `ZodValidationPipe` (`nestjs-zod`). Forms in the web app use the same schemas.
- Unknown fields are stripped. IDs are validated as UUIDs.

**IDs, dates, money, phones**
- Primary keys are UUIDs (`@default(uuid())`). Human identifiers (Student ID, Admission Number) are separate unique columns.
- Timestamps are stored in UTC (`timestamptz`) and returned as ISO 8601. The school's time zone is `Africa/Lagos`; display and date-only fields (date of birth, term dates) use `date` columns and `YYYY-MM-DD` strings.
- Phone numbers are stored in E.164 (`+2348031234567`). Normalisation lives in `packages/shared/src/phone.ts` (uses `libphonenumber-js`). Accepts `0803…`, `803…`, `234803…`, `+234803…`.
- Money is not part of this scope. If it ever appears, use integer kobo.

**Responses**
- Single resource: the object. Lists: `{ "items": [...], "page": 1, "pageSize": 25, "total": 312 }`. Default `pageSize` 25, max 100. Query params: `page`, `pageSize`, `q`, `sort` (`field` or `-field`), plus filters.
- Errors (global exception filter), always this shape:

```json
{
  "error": {
    "code": "SCORE_OUT_OF_RANGE",
    "message": "Test 1 must be between 0 and 20.",
    "details": [{ "path": ["rows", 3, "test1"], "message": "Must be at most 20" }],
    "requestId": "req_01J..."
  }
}
```

- Status codes: 400 validation, 401 no session, 403 not allowed, 404 not found **or not visible to this user** (never reveal that a resource exists to someone who cannot see it), 409 conflict (duplicate, already published, idempotency replay with different body), 423 locked (results published, account locked), 429 rate limited.
- Error codes are string constants in `packages/shared/src/errors.ts`, so the web app can show friendly messages.

**Idempotency**
- Endpoints that send SMS or create bulk data accept an `Idempotency-Key` header (UUID). The API stores the key with the result for 24 hours and returns the same result on replay.

**OpenAPI**
- `@nestjs/swagger` with Zod integration generates `/api/v1/docs` (disabled in production unless `ENABLE_API_DOCS=true`) and writes `apps/api/openapi.json` during build. The frontend generates its types from the shared Zod schemas, not from OpenAPI; OpenAPI is the human and agent reference.

**CSRF**
- See ADR-0005. Every state-changing request must send `X-Requested-With: asafa-web`.

## Consequences

- Good: one error shape and one list shape across ~100 endpoints; forms and API validate identically.
- Bad: Zod + Nest integration adds a dependency (`nestjs-zod`); pin it.
