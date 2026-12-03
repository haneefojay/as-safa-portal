# Frontend roadmap

One file per phase. See `docs/roadmap/roadmap-index.md` for how these line up with backend phases.

| Phase | File | Target dates | Consumes |
|---|---|---|---|
| FE-0 | [Foundation and design system](00-foundation.md) | 3–4 Dec | BE-0 |
| FE-1 | [Auth, portal shell, user management](01-auth-and-users.md) | 4–6 Dec | BE-1 |
| FE-2 | [Academic structure screens](02-academic-structure.md) | 6–8 Dec | BE-2 |
| FE-3 | [Bulk import](03-bulk-import.md) | 7–8 Dec | BE-3 |
| FE-4 | [Score entry, comments, review and publish](04-results.md) | 9–13 Dec | BE-4 |
| FE-5 | [Report cards, broadsheet, student results](05-report-cards-and-broadsheet.md) | 12–15 Dec | BE-5 |
| FE-6 | [Parent results page, SMS log, announcements](06-sms-and-parent-links.md) | 14–17 Dec | BE-6 |
| FE-7 | [Promotion](07-promotion.md) | 19–21 Dec | BE-7 |
| FE-8 | [Marketing website and news admin](08-website.md) | 19–24 Dec (can start earlier with placeholders) | BE-8 |
| FE-9 | [Polish, accessibility, performance, UAT fixes](09-polish-and-uat.md) | 19–28 Dec | BE-9 |

## How each phase file is structured

- **Header:** goal, dates, backend dependency, docs to read first.
- **Sub-phases (FE-n.m):** roughly one PR each, listing:
  - *Routes:* the pages, with the roles that can reach them.
  - *Build:* components and behaviour.
  - *API:* endpoints consumed (defined in the matching backend phase).
  - *States:* loading, empty, error, locked and success behaviour that must exist.
  - *Tests:* component and Playwright tests.
  - *Done when:* acceptance criteria on top of the shared Definition of Done.

## Rules for agents

1. Before building any screen: read `docs/design/design-system.md` and use the frontend skills in `.claude/skills/` (`frontend-design`, `web-design-guidelines`, `react-best-practices`, `asafa-ui`).
2. Build mobile first (360 px), then tablet and desktop.
3. Use shared Zod schemas from `@asafa/shared` for every form. Never re-type validation rules.
4. Never rely on hiding UI for security; the API enforces access. Still hide what a role cannot do.
5. If the API you need is not built yet, build against a typed mock in `src/lib/mocks/` that matches the backend roadmap's endpoint exactly, and remove the mock when the endpoint lands.
6. When Haneef sends reference screenshots, update the design system first, then the components; do not restyle screens one by one.
