# Open questions and working defaults

The brief (section 13) lists questions the school has not answered yet. We cannot wait for every answer, so each question has a **working default** that we build on now. Defaults are designed to be cheap to change when the real answer arrives.

**Rules for agents**
- Build on the working default. Do not invent a different one.
- Keep the default isolated (a constant, a setting, a single service) so it can be switched without a migration where possible.
- When Haneef records an answer, update the row here, update the linked ADR (status `Accepted` or `Superseded`), and check the phases listed in "Blocks".
- Never ask the school directly. Questions go through Haneef.

Status values: `Open` (no answer, building on default), `Answered` (school replied, default confirmed or replaced), `Closed` (implemented with the answer).

| # | Question (brief §13) | Working default | ADR | Blocks | Status |
|---|---|---|---|---|---|
| Q1 | Login identifier per role | **Answered (Haneef, 3 Dec 2026):** Students: Admission Number. Teachers: a Teacher ID typed by the Admin or Super Admin at creation (not the phone number). Admins and Super Admin: username. One `loginId` column, normalised | [ADR-0006](../adr/0006-login-identifiers.md) | BE-1, FE-1, BE-3 | Answered |
| Q2 | Exact class list and naming | Admin creates classes freely. Each class has a `level` (EARLY_YEARS, PRIMARY, JSS, SSS) and a sort order. Seed data uses Nursery 1–2, Primary 1–6, JSS1–3, SS1–3 for development only Built in BE-2 on this default (4 Dec 2026). | [ADR-0008](../adr/0008-academic-data-model.md) | BE-2 | Open |
| Q3 | Subject lists, departments, choose-one groups | Global subject catalogue. Subjects attached to a class per session. Choose-one groups per SS class per session: a student may take **at most one** subject from a group; the UI warns if a student takes none Built in BE-2 on this default (4 Dec 2026). Haneef, 4 Dec 2026: the catalogue starts from a starter list attached to no class (`pnpm db:catalogue`); the Admin picks each class's subjects and ticks each SS student's; departments are Science, Business, Humanities (Ministry names) and do not drive subjects. The school offers IRS, not CRS (seed only; the catalogue is editable). | [ADR-0008](../adr/0008-academic-data-model.md) | BE-2 | Open |
| Q4 | Sample spreadsheets and compulsory fields | Templates built from brief §5.3 and §5.4 fields. Column mapping kept in one config file per import type. Built in BE-3 and FE-3 on this default (4 Dec 2026); the import fixtures stand in until the school's sample arrives. | [ADR-0012](../adr/0012-excel-import.md) | BE-3 | Open |
| Q5 | How teachers are assigned | Flexible (teacher, class, subject, session) rows. At most one **active** teacher per class + subject + session. Class teacher is a separate (class, session) role Built in BE-2 on this default (4 Dec 2026). | [ADR-0008](../adr/0008-academic-data-model.md) | BE-2, BE-4 | Open |
| Q6 | Number of students, teachers, Admins | Design for up to 1,500 students, 100 teachers, 3 Admins. No pagination shortcuts that break above that | — | All | Open |
| Q7 | Report card and broadsheet templates | Our own clean A4 layout (see design system). Layout code isolated in one renderer module so it can be reworked to match the school's template | [ADR-0011](../adr/0011-pdf-generation.md) | BE-5, FE-5 | Open |
| Q8 | Grading scale, remarks, positions, averages | Configurable grade bands per school level. Default bands: A 70–100 Excellent, B 60–69 Very Good, C 50–59 Good, D 45–49 Fair, E 40–44 Pass, F 0–39 Fail. Class position by **average** (because SS students offer different numbers of subjects), competition ranking (1, 2, 2, 4). Positions and averages computed but each can be hidden by a setting | [ADR-0010](../adr/0010-results-lifecycle-and-scoring.md) | BE-4, BE-5 | Open |
| Q9 | Comment per student or per subject; principal's comment | One class teacher comment per student per term. Optional principal's comment field (Admin enters), hidden unless the setting is on | [ADR-0010](../adr/0010-results-lifecycle-and-scoring.md) | BE-4 | Open |
| Q10 | Publish per class or whole school | Per class per term. A "publish all ready classes" convenience runs the same per-class action in a loop | [ADR-0010](../adr/0010-results-lifecycle-and-scoring.md) | BE-4 | Open |
| Q11 | Who sends announcements; can class teachers see their broadsheet | Admins and Super Admin only. Class teachers cannot see the broadsheet. Both are permission constants, easy to flip | [ADR-0007](../adr/0007-authorization-model.md) | BE-5, BE-6 | Open |
| Q12 | SMS provider, sender name, credits | Provider adapter interface with a `FakeSmsProvider` for dev and tests. Real provider chosen when the school's account exists | [ADR-0013](../adr/0013-sms-outbox.md) | BE-6 | Open |
| Q13 | Absent vs zero | Each score component (Test 1, Test 2, Exam) can be a number, `ABS` (absent) or empty (not entered). `ABS` counts as 0 in the total and prints as "ABS". A result is complete when every component is a number or `ABS` | [ADR-0010](../adr/0010-results-lifecycle-and-scoring.md) | BE-4 | Open |
| Q14 | Domain and server access | Develop locally and on a staging box. Deployment docs written for any Ubuntu 24.04 VPS | [ADR-0015](../adr/0015-deployment.md) | BE-9 | Open |
| Q15 | Term dates | Admin enters them. Seed uses placeholder dates Built in BE-2 on this default (4 Dec 2026). | — | BE-2 | Open |
| Q16 | Logo, photos, website text | Placeholder shield and placeholder copy, clearly marked `TODO(content)` | — | FE-8 | Open |
| Q17 | SS3 at end of session | Outcome `GRADUATED` sets the student's status to `GRADUATED`. Their account stays able to log in and view past published results until an Admin deactivates it | [ADR-0008](../adr/0008-academic-data-model.md) | BE-7 | Open |

## Questions raised during planning (not in the brief)

These came up while writing the roadmap. They need Haneef's decision, and some need the school's answer.

| # | Question | Working default | Blocks | Status |
|---|---|---|---|---|
| Q18 | Are scores whole numbers only, or are half marks allowed (for example 12.5)? | Whole numbers only | BE-4 | Open |
| Q19 | Does a parent results link require a second check (for example the Admission Number)? | No second check. The token is long and random, and the page is rate limited and not indexed. Can be switched on by a setting | BE-6 | Open |
| Q20 | Is the news section managed from the same Admin login? (brief §10) | Yes, Admins manage news from the portal | BE-8 | Open |
| Q21 | Bulk-created accounts: how does the Admin hand out the initial passwords? | After a bulk import, a one-time credential sheet (Excel and printable PDF slips) can be downloaded once within 1 hour, then it is destroyed. Built in BE-3 and FE-3 on this default (4 Dec 2026): if it is lost, the fallback is a password reset per person. | BE-3 | Open |
| Q22 | Can two teachers share the same subject in the same class (for example two arms or a split syllabus)? | No. One active teacher per class + subject + session (see Q5) Built in BE-2 on this default (4 Dec 2026). | BE-2 | Open |
| Q23 | Are class arms (JSS1A, JSS1B) used? | Arms are separate classes (for example "JSS1 A"), so no special model is needed Built in BE-2 on this default (4 Dec 2026). | BE-2 | Open |
| Q25 | Can an announcement go to selected classes only (e.g. "SS3 parents"), or always to every parent? | Every parent (brief §5.10 wording). A class filter is small; Haneef decides whether it counts as in scope | BE-6, FE-6 | Open |
| Q26 | Should students have an alternative login (surname or name plus Admission Number, no password) that an Admin can switch on temporarily, for example when many students forget their passwords? | **Not built.** Password login only. Raised by Haneef on 3 Dec 2026 and left out of BE-1. Risk: names and Admission Numbers are not secret, so anyone could open another student's profile (address, parent phone, date of birth) while the switch is on. If wanted later it needs its own ADR and safeguards (auto-off, results-only session, no password change, audited toggle) and is new scope | BE-1, FE-1 | Open |
| Q27 | Brand colours. The brief (§2, §12) says navy and gold; the school has not supplied its colours or logo | **Haneef, 4 Dec 2026:** a soft blue (`#2E73B8`, from his reference screenshots; sky blue and `#2563EB` were tried first) on a light grey canvas with white cards, no accent colour, placeholder shield logo, until the school confirms. The website is paused until the school supplies content; it stays a placeholder. Tokens are named by role (`brand-*`), so the real palette only changes the marked block in `apps/web/src/styles/tokens.css`, `BRAND_THEME_COLOUR` and the table in `docs/design/design-system.md` (steps: design system, "Changing the brand colour"). FE-2.3: with no accent colour, the SS subject matrix marks choose-one group columns with a `brand-600` top border instead of the roadmap's gold (4 Dec 2026) | FE-0, all FE | Open |
| Q24 | Is gender shown on the report card? It is not in the confirmed student fields | Not collected (data minimisation). Adding it is a small change if the school's template needs it Haneef, 4 Dec 2026: religion and gender stay out unless the school asks in writing. | BE-1 | Open |
