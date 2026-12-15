# Roadmap index

How the backend and frontend roadmaps fit together, in what order to build, and how agents should use them.

## Source-of-truth order

When documents disagree, the higher one wins (and the lower one gets fixed):

1. `docs/brief/project-brief.md` (scope, confirmed decisions)
2. `docs/adr/` (architecture decisions)
3. `docs/decisions/open-questions.md` (working defaults for unanswered questions)
4. `docs/roadmap/` (what to build, in what order)
5. Code comments

## Phase map

| Backend | Frontend | Together they deliver | Target | Milestone |
|---|---|---|---|---|
| [BE-0 Foundation](backend/00-foundation.md) | [FE-0 Foundation and design system](frontend/00-foundation.md) | Running monorepo, CI, tokens and components, PDF spike | 3–4 Dec | |
| [BE-1 Auth and users](backend/01-auth-and-users.md) | [FE-1 Auth, shell, user management](frontend/01-auth-and-users.md) | Login, forced password change, students, teachers, Admins | 3–6 Dec | M1 |
| [BE-2 Academic structure](backend/02-academic-structure.md) | [FE-2 Academic screens](frontend/02-academic-structure.md) | Sessions, terms, classes, subjects, SS selection, assignments | 5–8 Dec | M1 |
| [BE-3 Bulk import](backend/03-bulk-import.md) | [FE-3 Import wizard](frontend/03-bulk-import.md) | Spreadsheet onboarding with credentials | 7–8 Dec | **M1: 8 Dec** |
| [BE-4 Results](backend/04-results.md) | [FE-4 Score entry, review, publish](frontend/04-results.md) | Scores, comments, completeness, publish | 9–13 Dec | M2 |
| [BE-5 Report cards and broadsheet](backend/05-report-cards-and-broadsheet.md) | [FE-5 Report cards and broadsheet](frontend/05-report-cards-and-broadsheet.md) | PDFs, broadsheet, student results | 11–15 Dec | M2 |
| [BE-6 SMS and parent links](backend/06-sms-and-parent-links.md) | [FE-6 Parent page, SMS log, announcements](frontend/06-sms-and-parent-links.md) | Results SMS, parent page, announcements | 14–17 Dec | **M2: 18 Dec** |
| [BE-9.1 Staging deploy](backend/09-hardening-and-deployment.md) | — | Demo environment | by 16 Dec | M2 |
| [BE-7 Promotion](backend/07-promotion.md) | [FE-7 Promotion](frontend/07-promotion.md) | End-of-session rollover | 19–21 Dec | Sign-off |
| [BE-8 Website content](backend/08-website-content.md) | [FE-8 Website](frontend/08-website.md) | Public site, news, enquiries | 19–24 Dec | Sign-off |
| [BE-9 Hardening and deployment](backend/09-hardening-and-deployment.md) | [FE-9 Polish and UAT](frontend/09-polish-and-uat.md) | Production, backups, export, UAT | 19–28 Dec | **Sign-off: 31 Dec** |

## Day-by-day plan

| Date | Backend | Frontend | Notes |
|---|---|---|---|
| Thu 3 Dec | BE-0 (all), start BE-1.1 | FE-0.1, FE-0.2 | PDF spike to Haneef by end of day |
| Fri 4 Dec | BE-1.1 to BE-1.3 | FE-0.3, FE-0.4, FE-1.1 | Component page review (design round 1) |
| Sat 5 Dec | BE-1.4, BE-1.5, start BE-2.1 | FE-1.2 to FE-1.5 | |
| Sun 6 Dec | BE-2.1 to BE-2.3 | FE-1.6, FE-2.1, FE-2.2 | |
| Mon 7 Dec | BE-2.4, BE-2.5, BE-3.1, BE-3.2 | FE-2.3 to FE-2.5 | Sample spreadsheet from school needed |
| Tue 8 Dec | BE-3.3 | FE-3 | **M1 demo** |
| Wed 9 Dec | BE-4.1, BE-4.2 | FE-4.1 (with mocks if needed) | |
| Thu 10 Dec | BE-4.3, BE-4.4 | FE-4.1, FE-4.2 | |
| Fri 11 Dec | BE-4.5, BE-4.6, start BE-5.1 | FE-4.3, FE-4.4 | Report card template from school needed |
| Sat 12 Dec | BE-5.1, BE-5.2 | FE-4.5, FE-5.1 | |
| Sun 13 Dec | BE-5.3 | FE-5.2, FE-5.3 | |
| Mon 14 Dec | BE-6.1, BE-6.2 | FE-5.4 | SMS provider account needed |
| Tue 15 Dec | BE-6.3, BE-6.4 | FE-6.1, FE-6.2 | |
| Wed 16 Dec | BE-9.1 staging deploy | FE-6.3 | |
| Thu 17 Dec | Fixes from full run-through, real SMS test | Fixes | Dry-run the demo script |
| Fri 18 Dec | — | — | **M2 demo to the school** |
| 19–21 Dec | BE-7, BE-9.2, BE-9.3 | FE-7, FE-8 start, FE-9 | School testing starts |
| 22–24 Dec | BE-8, BE-9.4, production deploy | FE-8, FE-9 | Training sessions |
| 25–28 Dec | UAT fixes, BE-9.5 | UAT fixes | Christmas: expect slower school feedback |
| 29–31 Dec | Buffer, handover | Buffer | **Sign-off 31 Dec** |

The plan has almost no slack before M2. If a day slips, use the slip rules below the same day; do not hope to catch up later.

## Slip rules (in order)

1. Never cut BE-4 to BE-6 / FE-4 to FE-6 (results, report cards, SMS). The school needs first-term results.
2. First to slip: FE-8 website polish (ship fewer pages with placeholder content), then BE-7/FE-7 promotion (needed only at session end, July 2027, but in scope; agree a delivery date with the school in writing if it moves past sign-off).
3. Simplify before cutting: e.g. broadsheet PDF can follow the Excel export by a few days; bulk class PDF can follow single PDFs.
4. Any slip or scope question goes to Haneef the same day.

## Dependencies on the school

Tracked in `docs/decisions/open-questions.md`. The ones that can block the schedule:

| Needed by | Item |
|---|---|
| 7 Dec | Sample student and teacher spreadsheets (Q4); class and subject lists (Q2, Q3) |
| 11 Dec | Report card and broadsheet templates, grading scale (Q7, Q8) |
| 14 Dec | SMS provider account and approved sender name (Q12) |
| 16 Dec | (Ideally) the VPS, else we demo on staging (Q14) |
| 22 Dec | Domain, VPS, logo, photos, website text (Q14, Q16) |

## How agents use the roadmap

**Starting work** (or run `/start-phase BE-4.2` in Claude Code):
1. Read `AGENTS.md`, then this index to find the current phase.
2. Open the phase file; read its header and the ADRs it lists.
3. Check `docs/decisions/open-questions.md` for questions the phase depends on; build on the working default.
4. For frontend work, read the design system and load the frontend skills.
5. Work one sub-phase per branch/PR: `feat/be-4.2-score-sheets`, `feat/fe-4.1-score-entry`.

**Pairing backend and frontend**
- Backend sub-phases should land before the frontend sub-phases that consume them. When they run in parallel, the frontend builds against a typed mock in `apps/web/src/lib/mocks/` that matches the endpoint table exactly, then removes the mock.
- If the frontend needs a field or endpoint the backend phase does not list, change the backend phase file first (small PR), then build. Do not invent endpoints in frontend code.

**Finishing work** (or run `/finish-phase BE-4.2`):
1. Check the sub-phase's "Done when" and the shared Definition of Done in `docs/testing/testing-strategy.md`.
2. Tick the checkbox in the progress table below.
3. In the PR description: what was built, what was not tested, any open question touched.

## Progress

Tick when merged to `main`.

| Sub-phase | Done | | Sub-phase | Done |
|---|---|---|---|---|
| BE-0.1 Monorepo | [x] | | FE-0.1 App scaffold | [x] |
| BE-0.2 API + worker | [x] | | FE-0.2 Tokens and fonts | [x] |
| BE-0.3 Prisma check | [x] | | FE-0.3 Base components | [x] |
| BE-0.4 CI | [x] | | FE-0.4 API client and shells | [x] |
| BE-0.5 PDF spike | [x] | | | |
| BE-1.1 Login and sessions | [x] | | FE-1.1 Login, change password | [x] |
| BE-1.2 Audit and policy | [x] | | FE-1.2 Dashboards | [x] |
| BE-1.3 Admins | [x] | | FE-1.3 Students | [x] |
| BE-1.4 Students | [x] | | FE-1.4 Teachers | [x] |
| BE-1.5 Teachers | [x] | | FE-1.5 Admins | [x] |
| | | | FE-1.6 Profiles, audit | [x] |
| BE-2.1 Sessions, terms | [x] | | FE-2.1 Sessions, terms | [x] |
| BE-2.2 Classes, subjects | [x] | | FE-2.2 Classes, subjects | [x] |
| BE-2.3 Assignments | [x] | | FE-2.3 Class detail, SS matrix | [x] |
| BE-2.4 Enrollments, SS subjects | [x] | | FE-2.4 Assignments | [x] |
| BE-2.5 Seed | [x] | | FE-2.5 Teacher view | [x] |
| BE-3.1 Templates | [x] | | FE-3.1 Import wizard | [x] |
| BE-3.2 Stage and validate | [x] | | | |
| BE-3.3 Commit, credentials | [x] | | | |
| BE-4.1 Scoring, settings | [x] | | FE-4.1 Score entry | [x] |
| BE-4.2 Score sheets | [x] | | FE-4.2 Comments | [x] |
| BE-4.3 Comments | [x] | | FE-4.3 Overview and review | [x] |
| BE-4.4 Review | [x] | | FE-4.4 Publish | [x] |
| BE-4.5 Publish | [x] | | FE-4.5 Settings | [x] |
| BE-4.6 Student results | [x] | | | |
| BE-5.1 Report card PDF | [x] | | FE-5.1 Report card component | [x] |
| BE-5.2 Class PDF job | [x] | | FE-5.2 Student results | [x] |
| BE-5.3 Broadsheet | [x] | | FE-5.3 Bulk print | [x] |
| BE-5.4 Report card template | [x] | | FE-5.4 Broadsheet | [x] |
| BE-5.5 Student photos on report cards | [x] | | FE-5.5 Report card template | [x] |
| | | | FE-5.6 Student photos on report cards | [x] |
| BE-6.1 SMS core | [x] | | FE-6.1 Parent page | [x] |
| BE-6.2 Parent links | [x] | | FE-6.2 SMS log | [x] |
| BE-6.3 Publish SMS | [x] | | FE-6.3 Announcements | [x] |
| BE-6.4 Announcements | [x] | | | |
| BE-7.1 Decisions | [x] | | FE-7.1 Promotion | [x] |
| BE-7.2 Rollover | [x] | | FE-7.2 Rollover | [x] |
| BE-8.1 News | [x] | | FE-8.1 Site pages | [x] |
| BE-8.2 Enquiries | [x] | | FE-8.2 Enquiry form | [x] |
| | | | FE-8.3 News admin | [x] |
| BE-9.1 Images, staging | [ ] | | FE-9.1 Consistency, a11y | [ ] |
| BE-9.2 Backups | [ ] | | FE-9.2 Performance | [ ] |
| BE-9.3 Data export | [x] | | FE-9.3 UAT triage | [ ] |
| BE-9.4 Security review | [ ] | | FE-9.4 Training support | [x] |
| BE-9.5 Go-live | [ ] | | FE-9.5 Data export screen | [x] |
