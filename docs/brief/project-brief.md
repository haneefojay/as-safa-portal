# As-Safa Academy: School Portal and Website. Project Brief

> Repo copy of the brief kept in the claude.ai Project "As-safa School Portal". The brief is the source of truth for scope. If this copy and the Project copy differ, the Project copy wins; ask Haneef to sync it.

Version 1.0, 24 November 2026. Status: requirements agreed with the client, development starting.

This brief is the single source of truth for the project. Items marked **Confirmed** were stated by the client or agreed in the signed documents. Items marked **Assumption** or **Recommendation** are proposals to be confirmed. Section 13 lists the open questions.

---

## 1. Project at a glance

| | |
|---|---|
| Client | As-Safa Academy, Agbara-Igbesa, Ogun State, Nigeria |
| School levels | Early Years (Nursery) through Primary, Junior Secondary (JSS1 to JSS3) and Senior Secondary (SS1 to SS3). Day and boarding students |
| Deliverables | 1. School portal (build first). 2. Informational marketing website (build second) |
| Developer | Haneef (sole developer). Umar Abdul Azeez is the co-signatory and the school's main point of contact |
| Deadline | **31 December 2026. Hard deadline** |
| Hosting | The school buys the domain and the server (VPS) in its own name. Development hands over credentials at sign-off |
| Price and scope | Fixed scope. Changes are quoted and charged separately (see section 12) |

---

## 2. Timeline and build priority

| Target date | Milestone |
|---|---|
| 26 Nov 2026 | Deposit received. Domain, server access, logo, class and subject lists and sample spreadsheets provided |
| 8 Dec 2026 | **M1:** portal core and academic structure working |
| 18 Dec 2026 | **M2:** results, report cards, broadsheet and SMS working. Demo to the school |
| 19 to 28 Dec 2026 | School testing, fixes, deployment, and training for Admins and teachers |
| 31 Dec 2026 | Final sign-off |

**Build order, because the deadline is hard:**
1. Auth, roles and user management, plus Excel bulk import
2. Academic structure and SS subject selection
3. Results entry, admin review and publish, report cards
4. SMS integration (results links first, announcements second)
5. Broadsheet polish
6. Marketing website (can be built in parallel with placeholder content)

If anything slips, the later items slip, never the results system. The school needs first-term results.

---

## 3. The school

- **Name:** As-Safa Academy (confirm official spelling: As-Safa / As-safa / Assafa before registering the domain).
- **Motto:** "A Journey to Excellence". Values: Knowledge, Faith, Character, Excellence. Tagline: "From Nursery to S.S.S."
- **Branding:** navy and gold, shield logo. Request the logo as a high-resolution file.
- **Curriculum notes:** Quran and Islamic Studies are ordinary subjects, scored like every other subject. Early Years classes are ordinary classes with the same scoring format.
- **Session:** 2026/2027 academic session, three terms.
- **Admissions:** an information page and enquiry form only. No online application or entrance exam system.

---

## 4. Users and roles

Parents do **not** have accounts. Their only touchpoint is an SMS with a link to their ward's published results.

| Capability | Student | Teacher | Admin | Super Admin |
|---|---|---|---|---|
| Log in | Yes | Yes | Yes | Yes |
| View own profile and **published** results | Yes | n/a | n/a | n/a |
| View own teacher profile | n/a | Yes | n/a | n/a |
| Enter scores and teacher comments | No | Only for assigned class and subject | No | No |
| Review report cards and broadsheets | No | No (to confirm for class teachers) | Yes | Yes |
| **Publish results** | No | **No** | **Yes** | Yes (assumption) |
| Manage students and teachers (create, edit, bulk upload, reset passwords, revoke access) | No | No | Yes | Yes |
| Manage sessions, terms, classes, subjects, SS subject selection | No | No | Yes | Yes |
| Record promotion and repeat decisions | No | No | Yes | Yes |
| Send announcements (SMS to parents) | No | To confirm | Yes | Yes |
| Create and revoke Admin accounts | No | No | No | **Yes** |

- Maximum of about three Admin accounts.
- A teacher must never be able to act on another teacher's classes, subjects or scores. Flexibility must not become inappropriate access.

---

## 5. Portal functional requirements

### 5.1 Authentication and account management (Confirmed)

- No email flows. No emailed links, no email-based password reset.
- When an Admin creates a student, the system **generates a random password of at most 6 characters** (letters and digits). It is shown to the Admin once, with a copy button, and is not displayed again afterwards. Store only a hash.
- The first login forces a password change (new password plus confirm). Only then can the student use the portal.
- The Admin can reset a student's password from the student's profile or the dashboard. A reset generates a new random 6-character password and forces another change at next login.
- Teachers use the same flow. The Admin can revoke a teacher's access (teacher leaves the school) and hand the position to a new teacher. Keep the history of what the old teacher entered.
- The Super Admin creates Admins and can revoke their access.
- **Recommendation:** because a 6-character password is weak, add rate limiting and temporary lockout after failed attempts, and require a minimum length for the password a user chooses (suggest 8).
- **Open:** what identifier does each role log in with (Student ID, Admission Number, phone number, username)? See section 13.

### 5.2 Academic structure (Confirmed)

- **Sessions** (for example 2026/2027) and **terms** (First, Second, Third) are dated. One term is active at a time.
- **Classes** are created by the Admin, covering Early Years through SS3.
- **Subjects per class:** for every class outside senior secondary, the Admin creates the subjects for that class. Every student in that class automatically offers all of them. No per-student subject field for those classes.
- **SS1, SS2, SS3:** students do not all take the same subjects.
  - Departments: Science, Arts, Commercial. Department is high level, **editable** (a student may switch), and does **not** determine the subjects.
  - Each student needs an **explicit list of subjects offered**, chosen by the Admin from the list of available subjects by ticking them, per student per session.
  - Some subjects are choose-one groups. Example: a Science student takes Agric or Fishery. Support optional subject groups.
- Academic data is dated and historical results must remain available after promotion.

### 5.3 Student profile (Confirmed)

| Field | Rule |
|---|---|
| First name, last name | Required |
| Middle name | Optional |
| Student ID | Separate field |
| Admission Number | Separate field. Search must find a student by Student ID, Admission Number, or name |
| Photo | Optional |
| Age | Required as requested. **Recommendation:** store date of birth and compute age |
| Parent's phone number | Required (used for SMS). Validate and normalise Nigerian formats to +234 |
| Class | Required |
| Home address | Required |
| State of origin | Required |
| SS students only | Department (editable) and the list of subjects offered |

More fields may be added later, so keep the schema easy to extend.

### 5.4 Teacher profile (Confirmed)

- First name and last name (no middle name), phone number, and the class they are attached to (class teacher).
- **Teacher, class and subject assignments must be flexible.** Example: one teacher is the class teacher of SS1 and also teaches Chemistry in SS1, SS2 and SS3. They must be able to upload Chemistry results for all three classes, and only those. Model assignments as (teacher, class, subject, session) rows, separate from the class-teacher role.
- The exact rules for how the school assigns teachers are still being gathered. Build the flexible model first.

### 5.5 Bulk onboarding (Confirmed)

- The school already has the student list in a spreadsheet. The Admin uploads an Excel file for students and for teachers, and everything is filled in. Manual entry stays available. Details can be edited at any time.
- **Recommendation:** downloadable template, row-level validation report, preview before saving, duplicate detection on Student ID and Admission Number, and a clear error list rather than all-or-nothing failure. The required fields must all be present in the spreadsheet. Confirm with the sample file.

### 5.6 Results (Confirmed unless marked)

- Scoring is the same across the whole school: **Test 1 over 20, Test 2 over 20, Exam over 60**, total over 100. Each score is recorded and shown individually on the report card, for every subject the student offers.
- A teacher enters scores for their assigned class and subject per term. Validate ranges (0 to 20, 0 to 20, 0 to 60). **Open:** how to treat an absent student versus a score of zero.
- Each student gets a **teacher's comment** on the report card, typed by the teacher. **Open:** one comment per student by the class teacher, or also per subject. See section 13.
- **Lifecycle:** teachers enter and edit while the result is unpublished. The Admin reviews each student's report card. If changes are needed, the Admin tells the teacher manually (outside the platform) and the teacher edits. When satisfied, the **Admin publishes**. A teacher cannot publish.
- **Recommendation:** lock published results, and allow only the Admin to unpublish and correct, with an audit log of every change.
- **Open:** publish per class per term (recommended) or the whole school at once.
- A built-in review and comment workflow between Admin and teacher is **not** in scope for now. Manual communication is intended.

### 5.7 Report card and broadsheet (Confirmed that both are required)

- **Report card:** a virtual report card per student, per term, viewable in the portal, printable and exportable as PDF. It shows the student's details, each subject with Test 1, Test 2, Exam and total, and the teacher's comment.
- **Open (ask the school for their current template):** grades and remarks, class position, class average, attendance, principal's comment, next term resumption date, cumulative or annual summary.
- **Broadsheet:** a class-level sheet of all students against all subjects per term, with totals, averages and positions. The Admin can view and export it. **Open:** who else can see it and the exact layout. Get a sample.

### 5.8 Parent results link (Confirmed)

- When the Admin publishes results, the system sends a bulk SMS to each parent's phone number with a link directly to their ward's results page.
- The page needs no login, is mobile first, and shows only published results.
- **Recommendation:** the link carries a long random token per student, never a guessable ID. Consider an extra check such as the Admission Number. Results of minors are personal data. The token must not expose any other student.

### 5.9 Promotion and repeating (Confirmed)

- The decision is made by the school and not by the platform. No criteria and no automatic rules (such as an average below 40 means repeat). That may come in the future but is **not** part of this scope.
- The Admin records the outcome for each student at the end of the session (promoted or repeating). The system then places students in the right class for the next session.
- For SS students, subject lists and departments for the new class are chosen again by the Admin. Offering the previous list as a starting point is a sensible convenience.
- **Open:** what happens to SS3 students at the end (graduated or alumni status).

### 5.10 Announcements (Confirmed)

- Staff type an announcement in an input box (for example a PTA meeting) and publish it. The system sends a bulk SMS to every parent's phone number.
- **Recommendation:** show the recipient count and the estimated SMS units before sending, require a confirmation, and keep a send log. Prevent duplicate sends.
- **Open:** which roles may post announcements (Admins only, or teachers too).

### 5.11 SMS integration

- Provider is to be chosen. Requirements: a Nigerian bulk SMS provider with an API, a route that reaches numbers on Do-Not-Disturb, and an approved sender name.
- The school creates and funds the SMS account in its own name.
- Messages over 160 characters use more than one SMS unit. Keep message text and links short.
- Handle failures: queue the sends, retry, and record delivery status per recipient. Delivery cannot be guaranteed and the agreement says so.

### 5.12 Admin dashboard

Manage sessions, terms, classes, subjects and departments. Create, search, edit, bulk upload and reset passwords for students and teachers. Assign teachers. Select SS subjects. Review report cards and broadsheets. Publish results. Record promotion decisions. Send announcements. Search must work by name, Student ID and Admission Number.

---

## 6. Draft data model

Session, Term, Class, Department, Subject, ClassSubject (subject offered by a class), SubjectGroup (choose-one options), Student, Enrollment (student, class, session, department), StudentSubject (student, subject, session, for SS), Teacher, TeachingAssignment (teacher, class, subject, session), User (role, password hash, must_change_password, status), Result (student, subject, term, test1, test2, exam, status), TeacherComment (student, term, text), PublishRecord (class, term, published by, time), PromotionDecision (student, session, outcome, next class), Announcement, SmsLog (recipient, message, status, time), AuditLog.

---

## 7. Non-functional requirements

- **Security:** role-based access enforced on the server, hashed passwords, HTTPS, rate limiting, secure session handling, and an audit log for result edits, publishing, password resets and role changes.
- **Data protection:** the portal holds data about children. Follow the Nigeria Data Protection Act 2023. Collect only what is listed, do not share or sell it, and plan a breach response (the agreement commits to telling the school within 72 hours). The school can export its data at any time.
- **Mobile first:** parents open SMS links on phones, often on slow connections.
- **Backups:** automated database backups with a copy off the server, and a restore that has actually been tested.
- **Scale:** small. The student and teacher counts are still to be confirmed.
- **Printing:** report cards and broadsheets must print cleanly on A4.

---

## 8. Technology stack (Decided)

TypeScript end to end, in one monorepo. Development is done with Claude Code.

- **Monorepo:** pnpm workspaces with Turborepo.
  - `apps/web`: one Next.js app for both the public website and the portal (route groups). Mobile first. The SMS results page is a light, server-rendered page.
  - `apps/api`: the NestJS API, plus a separate worker process for background jobs.
  - `packages/shared`: Zod schemas, types and constants (roles, the 20/20/60 score limits, phone formats). No Prisma types in this package.
- **Database:** PostgreSQL with Prisma, used only inside `apps/api` and pinned to an exact version. First-hour check: a clean build, one migration and one transaction. If Prisma 7 causes trouble with NestJS and pnpm, use Prisma 6.
- **Redis:** BullMQ background jobs (SMS and PDF generation), server-side sessions (so a teacher or Admin can be cut off instantly), login rate limiting, and caching of published results pages. Persistence (AOF) on, `maxmemory-policy noeviction`, bound to localhost with a password, `restart: unless-stopped`, monitored, with retention limits on completed jobs.
- **Authentication:** httpOnly cookie sessions, argon2 password hashing, rate limiting and temporary lockout.
- **SMS pattern:** publishing writes a pending `SmsLog` row for each recipient in the same database transaction as the publish record. The jobs are then queued in BullMQ with an idempotency key so no parent receives a duplicate. A small recovery job re-queues anything still pending. Throttle sends to the provider's limits. Keep queue access behind a `JobQueue` service so it can be swapped.
- **Documents and files:** PDFKit (or @react-pdf/renderer) for report cards and broadsheets, and ExcelJS for Excel import and export. Avoid Puppeteer, which is heavy on a small VPS. Build one report card PDF in the first days to prove the approach.
- **Deployment:** the school's VPS (Linux) with Docker Compose, Nginx (`/` to Next.js, `/api` to NestJS) and Let's Encrypt SSL. Access to the server is a school dependency, so confirm the VPS specs early. Keep configuration in environment variables and the deployment repeatable so handover is clean.

---

## 9. Out of scope (agreed in the signed documents)

- Parent accounts or a parent portal
- Online admission applications or entrance exams
- Fee payment, fee tracking and attendance
- Hostel or boarding management (only a Day/Boarding field on the student profile is included)
- Automated promotion rules
- A mobile app
- Email-based login or password-reset flows
- Content writing, photography and logo design
- A built-in admin-to-teacher review and comment workflow

Anything here, or any new feature, is a change request: quoted and charged separately, whether requested during development or after delivery.

---

## 10. Website (second phase)

- **Pages:** Home, About, News, Admissions (information and enquiry form), Contact and other standard pages.
- **News:** a simple way for staff to publish news without a developer.
- **Admissions:** information and an enquiry form only. The entrance exam dates on the school's flier have passed, so the school must supply current information.
- **Design:** navy and gold, the school's shield logo, a mobile-first layout, and real photographs from the school. The school supplies text, photos and logo.
- **Hosting:** on the school's domain and server, with SSL.
- **Open:** whether the news section is managed from the same Admin login as the portal.

---

## 11. Client dependencies (the timeline assumes these arrive on time)

Deposit; domain and server access; high-resolution logo; website text and real photos; student and teacher spreadsheets; class and subject lists; the rules for which teachers handle which classes and subjects; an SMS provider account with an approved sender name; feedback within 48 hours per milestone; one main contact person for approvals. A delay on the school's side moves the dates by the same number of days.

---

## 12. Scope and commercial rules that affect development

- The scope is fixed at signing. Changes go through a written quote and need approval before work starts.
- Design changes are limited to two rounds of revisions per module.
- First 3 months after sign-off: free fixes for errors in the delivered features only. Hosting and server issues, data entry, repeat training and problems caused by others' changes are not covered. After that, support terms are agreed separately.
- After deployment, keeping the domain, hosting and SMS accounts active and paid is the school's responsibility.

---

## 13. Open questions for the school

**Needed before M1 (8 Dec)**
1. What does each role log in with: Student ID, Admission Number, phone number, or a username?
2. The exact class list and naming (Nursery names, Basic or Primary 1 to 6, JSS1 to JSS3, SS1 to SS3).
3. Subject lists per class, including SS subjects, the department structure and the choose-one groups (for example Agric or Fishery).
4. Sample student and teacher spreadsheets, to confirm the compulsory fields.
5. How the school assigns teachers to classes and subjects today.
6. Number of students, teachers and Admins.

**Needed before M2 (18 Dec)**
7. The school's current report card and broadsheet templates.
8. The grading scale and remarks, and whether positions and averages are shown.
9. One teacher's comment per student, or per subject? Is there a principal's comment?
10. Publish per class or the whole school at once?
11. Which roles may send announcements? Can class teachers see their class broadsheet?
12. The SMS provider, sender name and who funds the credits.
13. Handling of an absent student versus a zero score.

**Needed before launch**
14. The domain name and its official spelling, and access to the server.
15. Term dates for the session.
16. The logo file, photographs and website text.
17. What happens to SS3 students at the end of the session.

---

## 14. Glossary

- **Basic / Primary:** the primary school classes. **JSS:** Junior Secondary School. **SS:** Senior Secondary School.
- **Broadsheet:** the class-level results sheet with every student and subject.
- **Session:** the school year (for example 2026/2027). **Term:** one of three divisions of the session.
- **Student ID vs Admission Number:** two separate identifiers per student, both searchable.
- **Publish:** the Admin action that makes results visible to students and parents and triggers the SMS.
