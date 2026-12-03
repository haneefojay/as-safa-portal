# FE-7: Promotion

- **Goal:** at session end, an Admin records outcomes class by class and applies the rollover with a clear preview.
- **Target:** 19–21 Dec 2026.
- **Backend:** BE-7.
- **Read first:** ADR-0008, brief §5.9 (no automatic rules).

---

## FE-7.1 Promotion screen

**Routes:** `/admin/promotion` (choose session and class), `/admin/promotion/[classId]`.

**Build**
- Class list with progress (decided/total).
- Class screen: table of students with third-term average shown **for reference only** (label it so; no colour-coded "fail" suggestion, since the platform must not imply a rule), outcome select (Promoted, Repeating, Graduated, Withdrawn), next class select (pre-filled suggestion), "Mark all as promoted to …" then edit exceptions. Save.

## FE-7.2 Rollover

**Routes:** `/admin/promotion/rollover`.

**Build:** choose target session (create it first if missing, link to FE-2.1); preview (counts per next class, students without decisions blocking the run, conflicts); "Apply" with ConfirmDialog (type the session name); result summary; reminders of next steps: "Choose SS subjects for the new session", "Copy teacher assignments" (button calling the copy endpoint), "Activate First Term".

---

## Phase exit criteria

- Run on a copy of the seed: rollover succeeds and the old session's results stay viewable.
