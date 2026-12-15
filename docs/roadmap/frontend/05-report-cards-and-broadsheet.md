# FE-5: Report cards, broadsheet and student results

- **Goal:** one report card component used everywhere (Admin preview, student view, parent page), clean printing, a usable broadsheet, and the student's results area.
- **Target:** 12–15 Dec 2026. Part of **M2**.
- **Backend:** BE-4.4, BE-4.6, BE-5.
- **Read first:** design system (report card section), ADR-0011.
- **Carried over from FE-4 (5 Dec 2026), do not miss:**
  - FE-5.1 (`ReportCard`) was built early, inside FE-4.3. Reuse it; do not rebuild it.
  - The Admin report card preview, `/admin/results/[classId]/students/[enrollmentId]` (FE-4.3), has no "Download PDF" yet because BE-5.1's PDF endpoint did not exist. Add the button there once BE-5.1 is built (the page carries a `TODO(FE-5)`), alongside the student page's download in FE-5.2.
- **Notes from the build (5 Dec 2026):**
  - FE-5.4 uses its own `BroadsheetTable`, not the shared `DataTable`: the broadsheet needs footer rows, a two-row header for Test 1/Test 2/Exam and a sticky name column, and must stay a scrollable table on phones rather than becoming cards. Detail and sort are URL parameters, so the page needs no client JavaScript.
  - Failing totals: the class level's lowest grade band (Q29).
  - FE-5.2: students can read only the active term's name, so a non-active unpublished term says "These results are not published yet." rather than naming the term.
  - FE-5.3: "Print all report cards" and "Open broadsheet" sit in a "Report cards and broadsheet" card on the class review page.
  - Browser printing of the report card got tighter print-only rows (`globals.css`), so a 16-subject JSS card fits one A4 page.

---

## FE-5.1 Report card component

**Build:** `ReportCard` (server-component friendly, no client JS needed) in `src/components/report-card/` taking the view model:
- Header with crest, school name (Geist bold; Fraunces was dropped in design system v0.4), motto; "First Term Report, 2026/2027".
- Student block; subject table (Test 1, Test 2, Exam, Total, Grade, Remark; ABS shown as "ABS"; not offered never appears); summary (total, average, position if present); comments; next term date.
- **Mobile layout:** subject rows become compact cards (subject name, then T1 · T2 · Exam · **Total** · Grade on one line). No horizontal scrolling on 360 px.
- **Print CSS:** A4, matches the PDF closely, navy lines only.
- Variants: `draft` ribbon; `compact` for the parent page.

**Tests:** Vitest render tests with fixtures (ABS, many subjects, no position).

## FE-5.2 Student results area

**Routes:** `/student/results` (list of published terms), `/student/results/[termId]`.

**Build:** list grouped by session; report card page with "Download PDF" and "Print"; friendly empty state ("Your First Term results are not published yet"). Session timeout for students is short (30 min); handle the 401 redirect gracefully.

**Tests:** Playwright flow 4 (student downloads own PDF; manually editing the URL to another term that is unpublished shows the empty state).

## FE-5.3 Bulk print (Admin)

**Build:** on the class review page: "Print all report cards" → starts job, shows progress bar (poll `/jobs/:id` every 2 s), then "Download PDF". Handles failure with retry.

## FE-5.4 Broadsheet

**Routes:** `/admin/results/[classId]/broadsheet`.

**Build**
- DataTable with sticky first column (student name) and sticky header; columns per subject (toggle "Show Test 1/Test 2/Exam" → `detail=components`); total, average, position; footer rows for class average, highest, lowest per subject; empty cells for subjects not offered (SS).
- Sort by position or name; highlight failing totals (below the pass band) in danger tint, configurable later.
- Export buttons: Excel and PDF.
- On phones: show a notice that the broadsheet is best on a larger screen and offer the downloads; still scrollable.

**API:** BE-5.3.

---

## FE-5.5 Report card template

Added 13 Dec 2026, with BE-5.4.

**Routes:** `/teacher/conduct/[classId]` (new); changes to `/teacher`, `/teacher/profile`, `/admin/teachers/[id]`, `/admin/settings`, `/admin/academics/sessions`, `/admin/results/[classId]`.

**Build**
- Report card component rebuilt to the school's layout (design system, "Report card"); still a server component, so the parent page works without JavaScript.
- Attendance and ratings sheet for class teachers: one reflowing grid (a card per student on phones), autosave, stale rows and publish lock as in the comments editor.
- Signature pad (canvas with pointer events, or upload a photo) on the teacher profile, the Admin teacher profile and Settings → Report card (head's signature and title). A notice for class teachers without a signature.
- "Days school opened" on the term row; school tagline in Settings → School.
- Class review: third progress bar, blockers with a link to fix each, Publish disabled while any remain; the head's remarks tab uses the title setting.

**API:** BE-5.4.

## FE-5.6 Student photos on report cards

Added 15 Dec 2026, with BE-5.5 (ADR-0023).

**Build**
- `ReportCard` shows `card.photo` at the right of the student details, at 3:4. Beside it the details take two rows. Still a server component, so the parent page works without JavaScript.
- Settings → Report card: a "Student photos" switch, off by default.
- Class review: an info notice listing students without a photo (up to 8 names, then "and N more"), each linked to their profile. Shown whenever the switch is on, published or not; never blocks publishing.

**Tests:** Vitest for the card (photo or none, parent card), the switch and the notice.

---

## Phase exit criteria

- The same student's numbers match across report card HTML, PDF, broadsheet screen and Excel (manual spot-check of 3 students recorded in the PR).
- Printing from the browser produces one A4 page for a 12-subject report card.
