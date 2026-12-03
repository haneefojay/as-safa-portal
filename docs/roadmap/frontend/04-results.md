# FE-4: Score entry, comments, review and publish

- **Goal:** teachers enter scores fast and safely on a phone or laptop; class teachers write comments; Admins see what is missing, review report cards and publish per class.
- **Target:** 9–13 Dec 2026. Part of **M2**. **Highest priority frontend phase.**
- **Backend:** BE-4.
- **Read first:** ADR-0010, design system ("Score entry grid", ConfirmDialog, StatusBadge).

---

## FE-4.1 Score entry (teacher)

**Routes:** `/teacher/scores/[classId]/[subjectId]` (term = active term; `?termId=` allowed for an edit window).

**Build**
- Header: class, subject, term, completion "28 of 34 complete", save status indicator, lock banner if published.
- **Desktop/tablet:** `ScoreGrid` as specified in the design system: keyboard navigation, `a`/`abs` → ABS, live total and grade (shared `computeTotal`, `gradeFor` with bands from `/grade-bands`), invalid cells highlighted with the limit, row status (empty, partial, complete).
- **Phone:** one student per card, large numeric inputs (`inputMode="numeric"`, `enterKeyHint="next"`), ABS toggle per component, Previous/Next, jump-to-student search.
- **Saving:** autosave changed rows after 1.5 s idle and on blur; batch into one `PUT`; retry with backoff on network failure; keep unsaved rows in memory and `localStorage` (key by user + class + subject + term; wrapped in try/catch); on 409 `STALE_ROW` reload those rows and highlight them ("Updated elsewhere, check this row"); on 423 switch to read-only with the banner.
- "Leave page" guard when unsaved rows exist.
- Filter: "Show incomplete only".

**API:** `GET/PUT /score-sheets`, `GET /grade-bands`.

**Tests:** Vitest: keyboard navigation, ABS parsing, range highlighting, autosave batching (fake timers), offline retry, stale-row handling. Playwright flow 2 (teacher enters scores in an assigned subject; URL of an unassigned subject shows "not found").

**Done when:** entering 35 students × 3 scores on a laptop takes under 5 minutes using only the keyboard, and on a phone the inputs are never hidden by the keyboard.

## FE-4.2 Comments (class teacher)

**Routes:** `/teacher/comments/[classId]`.

**Build:** list of students with average and completeness next to each comment box (so the teacher knows what to write); character count (500); comment-bank chips to insert text; autosave like scores; lock state.

## FE-4.3 Results overview and class review (Admin)

**Routes:** `/admin/results` (term overview), `/admin/results/[classId]` (class review), `/admin/results/[classId]/students/[enrollmentId]` (report card preview).

**Build**
- Overview: table of classes with progress bars (scores %, comments %), status badge (Not started, In progress, Ready, Published), filter by level, "Publish all ready classes" (ConfirmDialog listing classes and parent SMS count).
- Class review: per subject (teacher name + phone link `tel:` so the Admin can call, entered/total, missing students expandable); per student list with complete flag; "Preview report cards" opens the student preview with Previous/Next to page through the class quickly.
- Report card preview: the HTML report card component (FE-5.1) with a "DRAFT" ribbon when unpublished; Download PDF.
- Principal comments (only if the setting is on): inline editor per student.

**API:** `GET /terms/:termId/results-overview`, `GET /classes/:c/terms/:t/review`, `GET /report-cards/:e/:t`, `PUT .../principal-comments`.

## FE-4.4 Publish and unpublish

**Build** on the class review page:
- **Publish** (accent button): ConfirmDialog states "Publish JSS2 A First Term results. 34 students. 34 parents will receive an SMS (about 34 units)." with "Text parents" checkbox (default on), and requires typing the class name. If 409 `RESULTS_INCOMPLETE`: show the missing list and an "Publish anyway" path requiring a reason.
- **Published state:** banner with who/when, SMS status summary (from BE-6; links to SMS log), "Unpublish" (destructive; reason required; explains that parent links stop working and teachers can edit again).
- Idempotency key generated per dialog open and reused on retry.

**Tests:** Playwright flow 3 (publish → SMS rows → parent link) lands once FE-6 exists; Vitest for the confirm dialog's typed-name gate.

## FE-4.5 Settings (results-related)

**Routes:** `/admin/settings` (tabs: School, Report card, Grading).

**Build:** school name, motto, address, phone, logo upload; report card toggles (position, class average, grade, principal comment); grade bands editor per level with validation from shared `validateBands` (shows gaps/overlaps visually as a 0–100 bar).

---

## Phase exit criteria

- With seed data: a teacher completes a class on a phone, the class teacher adds comments, the Admin sees the class turn "Ready" and publishes it, and the published lock is visible to the teacher.
