# FE-2: Academic structure screens

- **Goal:** Admins set up sessions, terms, classes, subjects, departments, SS subject lists and teacher assignments quickly, including on a tablet.
- **Target:** 6–8 Dec 2026. Part of **M1**.
- **Backend:** BE-2.
- **Read first:** ADR-0008, design system (Combobox, DataTable, ConfirmDialog).

---

## FE-2.1 Sessions and terms

**Routes:** `/admin/academics/sessions`.

**Build:** sessions list with their three terms (dates, next term begins, active badge); create session; edit term dates inline; "Make active term" with ConfirmDialog ("Teachers will enter scores for Second Term from now on"). Global `AcademicContext` (from `/academic-context`) shown in the portal header: "2026/2027 · First Term".

## FE-2.2 Classes, subjects and departments

**Routes:** `/admin/academics/classes`, `/admin/academics/subjects`, `/admin/academics/departments`.

**Build**
- Classes: list grouped by level (Early Years, Primary, JSS, SS) in `sortOrder`; create/edit (name, level, order); drag or up/down buttons to reorder (buttons are enough; drag is optional).
- Subjects catalogue: list, create, edit, deactivate.
- Departments: simple list.

## FE-2.3 Class detail

**Routes:** `/admin/academics/classes/[id]` with tabs: **Subjects**, **Students**, **Teachers**, (SS only) **Subject groups**, **Subject selection**.

**Build**
- Subjects tab: session picker (defaults to current); multi-select from the catalogue with order; an "Add a new subject" box for a subject not in the catalogue (creates it with `POST /subjects` and adds it to this class's list); "Copy from last session"; removing a subject with results shows the 409 message and a forced-confirm dialog.
- Students tab: enrolled students (name, Admission Number, department for SS); add existing student; move student to another class (if allowed).
- Teachers tab: class teacher picker; table of subject → assigned teacher with a picker per row (409 "already assigned to Mr Okafor; replace?" handled with a confirm).
- Subject groups (SS): create group, pick member subjects from the class list.
- Subject selection (SS): **matrix** of students (rows) × available subjects (columns) with checkboxes, sticky first column and header, group columns visually grouped with a gold top border, per-row warnings ("no subject from Agric/Fishery"), per-row errors after save, "Copy previous session" per row and for all; Save sends the whole matrix (`PUT /classes/:id/subject-matrix`). On mobile: one student per card with checkbox list.

**States:** unsaved-changes guard when leaving the page; save disabled while invalid.

**Tests:** Vitest for the matrix: group conflict flagged locally before save; payload shape.

## FE-2.4 Teacher assignments

**Routes:** `/admin/teachers/[id]` (assignments section), `/admin/academics/assignments` (overview).

**Build**
- On the teacher profile: "Assign subjects": pick subject, then tick classes (e.g. Chemistry → SS1, SS2, SS3) → bulk endpoint; list of active assignments with End; class teacher role display.
- Overview page: grid of classes × subjects showing teacher initials, gaps highlighted in warning colour ("No teacher"), filter by level. This is the Admin's quick way to see what is missing before results start.

**API:** BE-2.3.

## FE-2.5 Teacher's own view

**Routes:** `/teacher` (home from FE-1.2) and `/teacher/classes/[classId]` (read-only class list for classes where they teach or are class teacher: names and Admission Numbers only).

---

## Phase exit criteria

- With an empty database, an Admin sets up a session, classes Nursery 1 to SS3, subjects, SS groups and teacher assignments in under 30 minutes using only the UI (timed run-through; note friction points as issues).
