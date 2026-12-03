---
description: Start work on a roadmap sub-phase (e.g. BE-4.2 or FE-4.1)
argument-hint: <sub-phase ID, e.g. BE-4.2>
---

You are starting roadmap sub-phase **$ARGUMENTS**.

1. Read `docs/roadmap/roadmap-index.md` and confirm $ARGUMENTS exists and that the sub-phases it depends on are ticked as done. If a dependency is not done, stop and tell me.
2. Open the phase file for $ARGUMENTS (`docs/roadmap/backend/` for BE, `docs/roadmap/frontend/` for FE). Read the phase header and the full sub-phase.
3. Read every ADR listed in the phase header.
4. Read `docs/decisions/open-questions.md` and list the questions that affect this sub-phase with their current working defaults.
5. For FE work: read `docs/design/design-system.md` and the `asafa-ui` skill; load `frontend-design` and `react-best-practices`.
6. For work touching auth, student data, results or SMS: read `docs/security/security-and-data-protection.md`.
7. Look at the existing code the sub-phase touches.

Then reply with a short plan, and **wait for my go-ahead** before writing code:
- Files to create or change
- Data model and migration changes
- Endpoints or screens, exactly as named in the roadmap
- Tests you will write
- Open questions affecting this work and the defaults you will use
- Anything in the roadmap that looks wrong or missing (do not fix it silently)

Create the branch `feat/<lowercase id>-<short-name>` once I approve.
