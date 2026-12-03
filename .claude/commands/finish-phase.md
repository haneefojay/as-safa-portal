---
description: Check a sub-phase against its Definition of Done and prepare the PR
argument-hint: <sub-phase ID, e.g. BE-4.2>
---

You are finishing roadmap sub-phase **$ARGUMENTS**.

1. Re-read the sub-phase in its roadmap file and the Definition of Done in `docs/testing/testing-strategy.md`.
2. Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm test:e2e` (backend) or the relevant web tests (frontend). Fix failures.
3. Go through every "Done when" item and every DoD checkbox. For each one, say met / not met / not applicable, with evidence (test name, file, or command output).
4. Backend: confirm every new route has `@Roles` or `@Public`, the access-matrix test covers it, and audited actions write audit rows. Confirm `docs/architecture/data-model.md` matches any schema change.
5. Frontend: confirm 360 px and desktop layouts, loading/empty/error states, and no raw hex colours.
6. If everything is met: tick $ARGUMENTS in the progress table in `docs/roadmap/roadmap-index.md`.
7. Draft the PR description:
   - Sub-phase: $ARGUMENTS
   - What changed
   - How it was tested
   - **What was not tested**
   - Open questions touched (and defaults used)
   - Screenshots needed (list them for me to capture if you cannot)

If anything is not met, list it and stop; do not tick the box.
