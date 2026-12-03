# Documentation

| Folder / file | What it is | Who reads it |
|---|---|---|
| [`brief/project-brief.md`](brief/project-brief.md) | The agreed scope, roles, workflows, timeline. **Source of truth.** | Everyone, first |
| [`roadmap/roadmap-index.md`](roadmap/roadmap-index.md) | How backend and frontend phases fit together, day-by-day plan, progress table | Every agent at the start of work |
| [`roadmap/backend/`](roadmap/backend/) | Backend phases: endpoints, jobs, tests, Definition of Done | Backend work |
| [`roadmap/frontend/`](roadmap/frontend/) | Frontend phases: screens, components, states, tests | Frontend work |
| [`adr/`](adr/) | Architecture Decision Records | Before changing anything cross-cutting |
| [`decisions/open-questions.md`](decisions/open-questions.md) | Questions for the school and the working defaults we build on | Before building on anything uncertain |
| [`architecture/overview.md`](architecture/overview.md) | System diagram, request lifecycle, module map | New agents |
| [`architecture/data-model.md`](architecture/data-model.md) | Tables and columns (kept in sync with Prisma) | Any schema work |
| [`security/security-and-data-protection.md`](security/security-and-data-protection.md) | Security rules, threats, NDPA notes, breach response | Auth, data, results, SMS work |
| [`design/design-system.md`](design/design-system.md) | Tokens, typography, components, patterns, anti-slop rules | All frontend work |
| [`testing/testing-strategy.md`](testing/testing-strategy.md) | Test layers and the shared **Definition of Done** | Everyone |
| [`ops/`](ops/) | Deployment, backups, SMS operations runbooks | Deployment and support |
| [`handover/`](handover/) | UAT checklist, guides for Admins and teachers, handover pack | 19–31 Dec |

Root files: `AGENTS.md` (all agents), `CLAUDE.md` (Claude Code; imports `AGENTS.md`).
