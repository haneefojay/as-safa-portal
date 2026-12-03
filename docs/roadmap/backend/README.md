# Backend roadmap

One file per phase. Start with `docs/roadmap/roadmap-index.md` to see how backend and frontend phases line up and in what order to build them.

| Phase | File | Target dates | Milestone |
|---|---|---|---|
| BE-0 | [Foundation](00-foundation.md) | 3 Dec | — |
| BE-1 | [Auth, roles and user management](01-auth-and-users.md) | 3–5 Dec | M1 |
| BE-2 | [Academic structure and SS subjects](02-academic-structure.md) | 5–7 Dec | M1 |
| BE-3 | [Excel bulk import](03-bulk-import.md) | 7–8 Dec | M1 |
| BE-4 | [Results entry, review and publish](04-results.md) | 9–12 Dec | M2 |
| BE-5 | [Report cards and broadsheet](05-report-cards-and-broadsheet.md) | 11–15 Dec | M2 |
| BE-6 | [SMS, parent links and announcements](06-sms-and-parent-links.md) | 14–17 Dec | M2 |
| BE-7 | [Promotion and session rollover](07-promotion.md) | 19–21 Dec | Sign-off |
| BE-8 | [Website content: news and enquiries](08-website-content.md) | 20–22 Dec | Sign-off |
| BE-9 | [Hardening, deployment, backups, export](09-hardening-and-deployment.md) | staging 16 Dec, production 22–28 Dec | Sign-off |

## How each phase file is structured

- **Header:** goal, dates, dependencies, ADRs to read first, open questions that affect it.
- **Sub-phases (BE-n.m):** each is roughly one PR. Each lists:
  - *Data model:* tables and migrations.
  - *Endpoints:* method, path, roles, purpose. All paths are under `/api/v1`.
  - *Rules:* business rules and validation the agent must implement.
  - *Jobs:* background jobs, if any.
  - *Tests:* the specific tests to write.
  - *Done when:* acceptance criteria, in addition to the shared Definition of Done in `docs/testing/testing-strategy.md`.
- **Phase exit criteria:** what must be demonstrable before moving on.

## Rules for agents

1. Work one sub-phase at a time. Read the phase header, the linked ADRs, and the sub-phase before writing code.
2. Do not build anything not in the sub-phase. If something seems missing, check `docs/brief/project-brief.md` §9 (out of scope) and ask Haneef.
3. If you must deviate (a better endpoint shape, a different table), stop and propose an ADR or a roadmap edit first.
4. Tick the sub-phase checklist and note anything not tested in the PR description.
5. Results are the priority. If time is short, BE-7 and BE-8 slip, never BE-4 to BE-6.
