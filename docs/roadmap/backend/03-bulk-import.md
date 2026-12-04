# BE-3: Excel bulk import

- **Goal:** Admins onboard the school's existing students and teachers from spreadsheets with a preview, a clear error list, and a one-time credential sheet.
- **Target:** 7–8 Dec 2026. Part of **M1 (8 Dec)**.
- **Depends on:** BE-1, BE-2 (classes and departments must exist to resolve names).
- **Read first:** ADR-0012, ADR-0006, ADR-0008.
- **Open questions:** Q4 (sample spreadsheet), Q21 (credential hand-out), Q1.
- **Pairs with:** FE-3.

---

## BE-3.1 Templates and mappings

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/imports/templates/students.xlsx` | ADMIN, SUPER_ADMIN | Template with instructions sheet, header row, dropdowns for Class, Department, Residency, State of origin |
| GET | `/imports/templates/teachers.xlsx` | ADMIN, SUPER_ADMIN | Template: Teacher ID, First name, Last name, Phone |

**Student columns:** Student ID*, Admission Number*, First name*, Middle name, Last name*, Date of birth* (DD/MM/YYYY), Parent phone*, Class*, Department (SS only), Home address*, State of origin*, Residency (Day/Boarding, default Day). (* required)

**Rules:** mapping files hold header aliases (case- and space-insensitive): e.g. `adm no`, `admission no`, `admission number`; `student id`, `student no`; `dob`, `date of birth`; `parent phone`, `guardian phone`, `parent's phone number`. Class matched by name case-insensitively, ignoring spaces (`jss 1a` = `JSS1 A`).

**Tests:** template opens (ExcelJS reload) with the right headers and data validation.

## BE-3.2 Upload, parse, validate, stage

**Data model:** `ImportBatch`; `IdempotencyKey` (generic, first used by commit in BE-3.3).

| Method | Path | Roles | Purpose |
|---|---|---|---|
| POST | `/imports/students` | ADMIN, SUPER_ADMIN | Multipart `file` → staged batch summary |
| POST | `/imports/teachers` | ADMIN, SUPER_ADMIN | Same for teachers |
| GET | `/imports/:id` | ADMIN, SUPER_ADMIN | Summary + paginated rows with `status` (valid, invalid, duplicate, update) and `errors[]` per row |
| GET | `/imports/:id/errors.xlsx` | ADMIN, SUPER_ADMIN | Invalid rows with an Errors column |
| DELETE | `/imports/:id` | ADMIN, SUPER_ADMIN | Discard |
| GET | `/imports` | ADMIN, SUPER_ADMIN | Recent batches |

**Rules**
- Only `.xlsx` (check magic bytes `PK`), ≤ 5 MB, ≤ 3,000 data rows, first worksheet unless a sheet named "Students"/"Teachers" exists.
- Normalise: trim, collapse spaces, title-case names (keep `Mc`, `O'` as typed if already mixed case), phone → E.164, dates from Excel serial numbers, `DD/MM/YYYY`, `D/M/YYYY`, `YYYY-MM-DD`. Text dates are always read day first. (The earlier "reject ambiguous dates if the column format says US" rule was dropped in BE-3: a real date cell is an unambiguous serial whatever its display format.)
- Validate each row with the shared Zod schema. Collect all errors per row (not just the first), each with column name.
- Duplicates: within the file (same Student ID / Admission Number / Teacher ID / teacher phone) → all but the first marked duplicate; against DB → `update` candidate if every identifier matches the same record, else invalid, with an error naming the clashing column (there is no separate `conflict` status).
- Summary: `{ total, valid, invalid, duplicates, updates, creates }`.

**Tests:** fixtures in `apps/api/test/fixtures/imports/`: clean file (all valid), file with 5 bad rows (each error type), file with in-file duplicates, file with DB conflicts, file with Excel date serials and mixed phone formats, a `.csv` renamed to `.xlsx` (rejected), an oversized file (rejected).

## BE-3.3 Commit and credentials

| Method | Path | Roles | Purpose |
|---|---|---|---|
| POST | `/imports/:id/commit` | ADMIN, SUPER_ADMIN | `{ mode: "create-only" \| "create-and-update" }` + `Idempotency-Key` → `{ created, updated, skipped, credentialsAvailableUntil }` |
| GET | `/imports/:id/credentials.zip` | ADMIN, SUPER_ADMIN | One-time download of a zip containing `credentials.xlsx` (name, class, login ID, temporary password) and `credential-slips.pdf` (A4, 10 cut-out slips per page) |

**Rules**
- Commits valid rows in chunks of 200, each chunk in a transaction (creates User + Student + Enrollment for the current session; teachers: User + Teacher). One audit row `import.committed` with counts; individual `user.created` rows too.
- Batch status COMMITTED; a second commit → 409 (idempotency replay returns the first result).
- Credentials: encrypted with AES-256-GCM (`CREDENTIALS_ENCRYPTION_KEY`) into Redis key `import-creds:<batchId>` with TTL 1 h. The zip download reads and deletes the key atomically (`GETDEL`), so it works exactly once. Both files come in one zip so the Admin cannot lose one format by downloading the other. Audited as `export.downloaded`.
- `update` mode updates profile fields only, never passwords.

**Jobs:** maintenance job `imports.expire` (hourly): set STAGED batches past `expiresAt` to EXPIRED and null out `rows`; also null out `rows` of COMMITTED batches past `expiresAt` (24 h retention of personal data; summary and commit result stay). The same job deletes expired `IdempotencyKey` rows.

**Tests:** commit creates the right counts and enrollments; second download → 410 `CREDENTIALS_ALREADY_DOWNLOADED`; after TTL → 410; credentials never appear in logs (assert logger mock); update mode does not touch passwords.

---

## Phase exit criteria

- The anonymised sample spreadsheet from the school (or our fixture until it arrives) imports with a readable error report, and the corrected rows import on a second upload.
- Credential slips print correctly.
- **M1 complete:** auth, user management, academic structure and import demonstrated end to end.
