# FE-9: Polish, accessibility, performance and UAT fixes

- **Goal:** the portal feels finished: consistent, accessible, fast on slow networks, and every UAT issue from the school is triaged.
- **Target:** 19–28 Dec 2026 (alongside school testing and training).
- **Backend:** BE-9.
- **Read first:** `docs/handover/uat-checklist.md`, `docs/design/design-system.md`.

---

## FE-9.1 Consistency and accessibility pass

- Walk every screen against the design system and the `web-design-guidelines` skill; fix spacing, typography, empty/error states.
- axe checks (Playwright `@axe-core/playwright`) on the main pages of each role; zero serious or critical issues.
- Keyboard-only run of: login, score entry, publish.
- Screen reader smoke test (TalkBack on Android) of login and the parent page.

## FE-9.2 Performance on slow networks

- Test with Chrome DevTools "Slow 4G" and a mid-range Android profile: login, teacher score entry, parent page.
- Bundle check (`@next/bundle-analyzer`): no route over 200 KB JS gzipped except the score grid and broadsheet.
- Images optimised; fonts subset (Latin).

## FE-9.3 UAT triage

- Every issue from the school goes into GitHub Issues with a label: `bug` (fix, free), `change-request` (outside scope; Haneef quotes it, brief §12), `content` (school supplies), `training`.
- Design feedback counts toward the two revision rounds per module (brief §12). Track rounds in the issue labels (`design-round-1`, `design-round-2`).

## FE-9.4 Training material support

- Short in-app help text on the trickiest screens (score entry, SS subject selection, publish).
- Screenshots for `docs/handover/admin-guide.md` and `teacher-guide.md` captured with Playwright from the seed data (no real student data).

## FE-9.5 Data export screen

Added 15 Dec 2026 (Haneef): the screen for BE-9.3, so the school can take its data without the developer.

- Settings → **Data export** tab (Admins): what the zip includes and leaves out, "Export all school data", progress while the job runs (polled like bulk printing, FE-5.3), then "Download zip" (kept 24 hours).
- States: starting failed, lost track (check again), failed, expired (start again), download error.
- **Done when:** an Admin downloads the zip from the screen at 360 px and desktop; Vitest covers the states.

---

## Phase exit criteria

- UAT checklist signed off by the school; no open `bug` issues of severity high.
