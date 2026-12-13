# BE-5: Report cards and broadsheet

- **Goal:** printable A4 report card PDFs (single and whole class) and a class broadsheet viewable as data and exportable to Excel and PDF.
- **Target:** 11–15 Dec 2026 (PDF work can start as soon as BE-4.4 lands). Part of **M2 (18 Dec)**.
- **Depends on:** BE-4.4 (`ReportCardService.buildViewModel`), BE-0.5 spike.
- **Read first:** ADR-0011, ADR-0010, `docs/design/design-system.md` (report card section).
- **Open questions:** Q7 (template), Q8 (positions and averages), Q11 (class teacher broadsheet access).
- **Pairs with:** FE-5.

---

## BE-5.1 Report card PDF

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/report-cards/:enrollmentId/:termId/pdf` | ADMIN, SUPER_ADMIN (any status, "DRAFT" watermark when unpublished) | PDF |
| GET | `/me/results/:termId/pdf` | STUDENT (published only) | Own PDF |

**Rules**
- Renderer `report-card.renderer.ts` turns the view model into A4 portrait per the design system: header with crest and school details from settings, student block, subject table (Test 1, Test 2, Exam, Total, Grade, Remark), summary (total, average, position if enabled), grade key, comments, next term date.
- Unpublished preview prints a diagonal "DRAFT, NOT PUBLISHED" watermark.
- Long names and many subjects: table fits up to 20 subjects on one page (font scales to 9 pt min); beyond that, continues on page 2 with header repeated.
- Cache published PDFs on disk at `tmp/pdf/<publicationId>-v<version>-<enrollmentId>.pdf`; serve from cache when present.
- `Content-Disposition: inline; filename="<Surname>_<Firstname>_<Term>_<Session>.pdf"` (sanitised).

**Tests:** renderer unit tests with fixtures (12 subjects; 22 subjects → 2 pages; all ABS; very long name; position hidden by setting); e2e: student gets own PDF, not another's (404); unpublished → watermark text present.

## BE-5.2 Whole-class PDF (job)

| Method | Path | Roles | Purpose |
|---|---|---|---|
| POST | `/classes/:classId/terms/:termId/report-cards/bulk-pdf` | ADMIN, SUPER_ADMIN | Starts a job → `{ jobId }` |
| GET | `/jobs/:jobId` | ADMIN, SUPER_ADMIN (own jobs) | `{ state, progress, downloadUrl? }` |
| GET | `/jobs/:jobId/download` | ADMIN, SUPER_ADMIN (own jobs) | The merged PDF |

**Jobs:** queue `pdf`, processor `report-cards.bulk`: builds view models, renders one PDF document with one student per page (a fresh page per student, not file merging), reports progress every 10 students, writes to `tmp/pdf/`, expires after 24 h (`maintenance` cleanup). Concurrency 1 (protect the small VPS).

**Tests:** job completes for a 40-student class in under 30 s locally; progress updates; another Admin's job id → 404.

## BE-5.3 Broadsheet

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/classes/:classId/terms/:termId/broadsheet` | ADMIN, SUPER_ADMIN | JSON: subjects (columns), students (rows) with per-subject total (and optionally components), student total, average, position; per-subject class average, highest, lowest; class average |
| GET | `/classes/:classId/terms/:termId/broadsheet.xlsx` | ADMIN, SUPER_ADMIN | Excel export |
| GET | `/classes/:classId/terms/:termId/broadsheet.pdf` | ADMIN, SUPER_ADMIN | A4 landscape PDF |

**Rules**
- Query param `detail=totals|components` (components = 3 sub-columns per subject).
- SS classes: a student who does not offer a subject shows an empty cell (not 0) and that subject does not count in their average.
- Excel: frozen header row and name column, number formats, print setup (landscape, fit to width, repeat header row), school name and class/term in the header. Formulas are **not** used (values only) so the file matches the portal exactly.
- PDF: landscape, repeats header on each page, splits subject columns across pages if they do not fit at 7 pt.
- Q11 default: class teachers have no access. If the school says yes, add TEACHER (class teacher of that class) to the roles and the policy; nothing else changes.

**Tests:** broadsheet numbers equal the report card view models for every student (consistency test); SS empty cells; Excel opens with ExcelJS and the values match; PDF page count for 20 subjects × 45 students.

---

## BE-5.4 Report card template

Added 13 Dec 2026, when the school's template arrived (Q7, Q8, Q9, Q31; ADR-0021).

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/classes/:classId/terms/:termId/conduct` | TEACHER (class teacher), ADMIN, SUPER_ADMIN | Days present and the six affective traits per student, with `daysOpened` |
| PUT | `/classes/:classId/terms/:termId/conduct` | TEACHER (class teacher) | Save changed rows; stale rows 409, locked after publish 423 |
| GET, PUT | `/me/signature`, `/me/signature/image` | TEACHER | The teacher's own signature |
| GET, PUT | `/teachers/:id/signature`, `.../image` | ADMIN, SUPER_ADMIN | A teacher's signature, uploaded or drawn by an Admin |
| GET, PUT | `/settings/head-signature`, `.../image` | ADMIN, SUPER_ADMIN | The head's signature |

**Rules**
- Migration `report_card_template`: `Term.daysOpened`, conduct columns on `TermComment`, `Teacher.signatureKey`/`signatureUpdatedAt`; settings `reportCard.headTitle` and `school.tagline`; `reportCard.showPrincipalComment` removed. Default grade bands become A 80–100 … F 0–39.
- Report card view model v2: subject position, attendance, affective domain, head's remark, both signatures as data URIs (frozen in the published snapshot); `upgradeReportCard` reads v1 snapshots.
- Publish blockers that `force` cannot override: days opened not set, no class teacher, class teacher without a signature, no head signature, days present above days opened. Missing conduct counts as incomplete (force with a reason).
- PDF renderer follows the new layout; a 16-subject card fits one A4 page.
- Report card diff (ADR-0020): attendance and traits count as RESULTS, subject position as POSITION, signatures and title are ignored.

**Tests:** `test/report-card-template.e2e-spec.ts` (conduct CRUD, scope, audit, lock; signature roles, validation, audit; each blocker; forced publish freezes signatures); unit tests for subject positions, the diff, `upgradeReportCard` and the renderer.

---

## Phase exit criteria

- A whole class's report cards print on A4 from one click; a single card downloads in under 1 s.
- Broadsheet on screen, in Excel and in PDF all show identical numbers.
- When the school's template arrives, the change is limited to `report-card.renderer.ts` and settings. (The template added data as well as layout; see BE-5.4.)
