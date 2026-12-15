# Data model

Target model for `apps/api/prisma/schema.prisma`. Keep this file in sync with the schema: any migration that adds or changes a table updates this file in the same PR.

Conventions: UUID primary keys (`id`), `createdAt` and `updatedAt` on every table, `timestamptz` for times, `date` for date-only fields, enums in `PascalCase` with `UPPER_SNAKE` values. Soft delete (`deletedAt`) only where stated.

**In the schema so far:** `User`, `AuditLog` (BE-0.3, migration `init_user_audit`); `Student`, `Teacher` (BE-1, migration `be1_students_teachers`, which also enables `pg_trgm` and adds trigram indexes on `lower(first || ' ' || coalesce(middle || ' ', '') || last)` for students and `lower(first || ' ' || last)` for teachers). `AuditLog.actorRole` is nullable for system actions with no user. `User.displayName` is set for every role (students and teachers: first and last name) so login and audit views need no join. `Student.studentNumber` and `admissionNumber` are stored uppercased. Academic structure (BE-2, migration `be2_academic_structure`): `AcademicSession`, `Term`, `SchoolClass`, `Department`, `Subject`, `ClassSubject`, `SubjectGroup`, `SubjectGroupMember`, `Enrollment`, `StudentSubject`, `TeachingAssignment`, `ClassTeacherAssignment`. Partial unique indexes and checks are in the migration SQL, not the Prisma schema: one active term, one CURRENT session, one active teaching assignment per (class, subject, session), one active class teacher per (class, session), and `Term.number` between 1 and 3. Results (BE-4): `SchoolSetting`, `GradeBand` (migration `be4_settings_grade_bands`, with a CHECK that a band lies within 0–100 and min ≤ max); `Result` (migration `be4_results`, with CHECKs for the score ranges and that a component is never both scored and ABS); `TermComment` (migration `be4_term_comments`, with 500-character CHECKs); `ResultPublication`, `ReportCardSnapshot` and the `PublicationStatus` enum (migration `be4_publication`, with CHECKs that the version is never negative, that a PUBLISHED row has a publisher, a time and version ≥ 1, that a forced publish has a reason, and that snapshots have version ≥ 1). Report card template (BE-5.4, migration `report_card_template`): `Term.daysOpened`, the attendance and affective-domain columns on `TermComment`, `Teacher.signatureKey` and `signatureUpdatedAt`, with CHECKs for days opened (1–366), days present (0–366) and each trait (1–10); it also deletes the retired `reportCard.showPrincipalComment` setting row. Every other table is still a target.

## Identity

| Table | Key columns | Notes |
|---|---|---|
| **User** | `role` (SUPER_ADMIN, ADMIN, TEACHER, STUDENT), `loginId` unique, `passwordHash`, `mustChangePassword`, `status` (ACTIVE, REVOKED), `displayName?`, `lastLoginAt?`, `passwordChangedAt?` | One role per user (ADR-0006). Admin profile = `displayName` |
| **Student** | `userId` unique, `studentNumber` unique (the school's "Student ID"), `admissionNumber` unique, `firstName`, `middleName?`, `lastName`, `dateOfBirth`, `parentPhone` (E.164), `homeAddress`, `stateOfOrigin`, `residency` (DAY, BOARDING), `photoKey?` (on report cards when `reportCard.showPhoto` is on, ADR-0023), `status` (ACTIVE, GRADUATED, WITHDRAWN), `extra jsonb` | `extra` holds future fields until promoted to columns. Search index: trigram on names, btree on numbers |
| **Teacher** | `userId` unique, `firstName`, `lastName`, `phone` (E.164) unique, `status` (ACTIVE, LEFT), `signatureKey?`, `signatureUpdatedAt?` | The Teacher ID is the user's `loginId` (ADR-0006); API field `teacherNumber`. `signatureKey` is the private storage key of the teacher's signature PNG (`private/signatures/<uuid>.png`, ADR-0021); the API returns only `signatureUpdatedAt` |

`studentNumber` is used in code to avoid confusion with the `id` primary key. The UI label is "Student ID".

## Academic structure

| Table | Key columns | Notes |
|---|---|---|
| **AcademicSession** | `name` unique ("2026/2027"), `startDate`, `endDate`, `status` (UPCOMING, CURRENT, CLOSED) | partial unique on `status` where CURRENT. Activating a term makes its session CURRENT and any other CURRENT session CLOSED |
| **Term** | `sessionId`, `number` (1–3), `name`, `startDate`, `endDate`, `nextTermBegins?`, `daysOpened?`, `isActive` | unique (sessionId, number); partial unique on `isActive` where true. `daysOpened` is the whole school's "times school opened" for the report card (1–366); publishing needs it |
| **SchoolClass** | `name` unique, `level` (EARLY_YEARS, PRIMARY, JSS, SSS), `sortOrder`, `isActive` | Arms are separate classes |
| **Department** | `name` unique | Starter catalogue (`pnpm db:catalogue`): Science, Business, Humanities |
| **Subject** | `name` unique, `code?` unique, `isActive` | Global catalogue. Starts with the starter subjects (`starter-catalogue.ts`), attached to no class |
| **ClassSubject** | `classId`, `sessionId`, `subjectId`, `sortOrder` | unique (classId, sessionId, subjectId). Order on report card |
| **SubjectGroup** | `classId`, `sessionId`, `name` | SS only. unique (classId, sessionId, name). A subject is in at most one group per class + session (checked in the service) |
| **SubjectGroupMember** | `groupId`, `subjectId` | unique (groupId, subjectId) |
| **Enrollment** | `studentId`, `sessionId`, `classId`, `departmentId?`, `status` (ACTIVE, COMPLETED) | unique (studentId, sessionId). Index (sessionId, classId). The rollover (BE-7.2) marks source enrollments COMPLETED and creates the next session's; an SS enrollment it creates from a non-SS class (JSS3 → SS1) has no department until the Admin sets it (Haneef, 5 Dec 2026) |
| **StudentSubject** | `enrollmentId`, `subjectId` | SS only. unique (enrollmentId, subjectId) |
| **TeachingAssignment** | `teacherId`, `classId`, `subjectId`, `sessionId`, `startedAt`, `endedAt?` | partial unique (classId, subjectId, sessionId) where endedAt is null. Index (teacherId, sessionId) |
| **ClassTeacherAssignment** | `teacherId`, `classId`, `sessionId`, `startedAt`, `endedAt?` | partial unique (classId, sessionId) where endedAt is null |

## Results

| Table | Key columns | Notes |
|---|---|---|
| **Result** | `enrollmentId`, `subjectId`, `termId`, `test1?`, `test2?`, `exam?` (smallint), `test1Absent`, `test2Absent`, `examAbsent`, `enteredById`, `updatedById`, `deletedAt?` | unique (enrollmentId, subjectId, termId), index (termId, subjectId). Check constraints for ranges and scored-or-ABS (ADR-0010). `updatedAt` is the optimistic-concurrency token of score sheets. Soft-deleted when a subject is removed with `force`; a later save revives the row |
| **TermComment** | `enrollmentId`, `termId`, `classTeacherComment?`, `classTeacherId?` (Teacher), `classTeacherCommentAt?`, `principalComment?`, `principalCommentById?` (User), `principalCommentAt?`, `daysPresent?`, `punctuality?`, `neatness?`, `honesty?`, `cooperation?`, `attentiveness?`, `leadership?`, `conductById?` (Teacher), `conductAt?` | unique (enrollmentId, termId), index (termId). Each part's `...At` is its concurrency token, so a head's remark never makes the class teacher's edit stale, and conduct (attendance and ratings) has its own. `principalComment` keeps its name but is the head's remark (title from `reportCard.headTitle`). Days absent is computed as `Term.daysOpened − daysPresent`, never stored. Traits 1–10 |
| **GradeBand** | `level`, `minScore`, `maxScore`, `grade`, `remark`, `sortOrder` | unique (level, grade). Admin editable per level, validated for gaps and overlaps (`validateBands`). A level with no rows uses the Q8 defaults |
| **ResultPublication** | `classId`, `termId`, `status` (UNPUBLISHED, PUBLISHED), `version` (0 until first publish), `publishedById?`, `publishedAt?`, `unpublishedById?`, `unpublishedAt?`, `unpublishReason?`, `forced`, `forceReason?`, `editableUntil?` | unique (classId, termId), index (termId). No row = never published. An edit window on a never-published class creates the row with version 0. Publishing clears `editableUntil` |
| **ReportCardSnapshot** | `publicationId`, `version`, `enrollmentId`, `termId`, `payload jsonb` | unique (publicationId, version, enrollmentId), index (enrollmentId, termId). `payload` is `reportCardSchema` with status PUBLISHED. Only snapshots of the publication's current version are served, and only while PUBLISHED; older ones are kept for history |
| **ParentLink** | `enrollmentId`, `termId`, `tokenHash` unique (sha256 hex), `revokedAt?`, `lastViewedAt?`, `viewCount` | Index (enrollmentId, termId); partial unique index on (enrollmentId, termId) where `revokedAt` is null, so one active link per student per term (migration SQL). The plain token is never stored (ADR-0014). Added in BE-6 |

## Messaging

| Table | Key columns | Notes |
|---|---|---|
| **Announcement** | `message` (GSM-safe text as sent), `audience jsonb` (`{ type: "ALL" }`), `segments`, `recipientCount`, `createdById`, `idempotencyKey` unique | Index (createdAt). No status column: SENDING / DONE is worked out from its SmsLog rows. Added in BE-6 |
| **SmsLog** | `kind` (RESULTS_LINK, ANNOUNCEMENT), `sourceId` (publication or announcement id), `enrollmentId?` (RESULTS_LINK only), `dedupeKey` unique, `phone` (E.164), `message`, `segments`, `status` (PENDING, QUEUED, SENT, DELIVERED, FAILED, UNDELIVERABLE), `attempts`, `providerMessageId?`, `lastError?`, `queuedAt?`, `sentAt?`, `deliveredAt?`, `failedAt?`, `createdAt` | Index (status, createdAt), (kind, sourceId), (providerMessageId), (enrollmentId). `message` is sensitive for RESULTS_LINK (holds the token): Admin views mask it. Dedupe keys: `results:<publicationId>:<version>:<enrollmentId>`, a resend adds `:resend:<parentLinkId>`; `announcement:<announcementId>:<phone>` (ADR-0013). Added in BE-6 |

## Lifecycle and operations

| Table | Key columns | Notes |
|---|---|---|
| **PromotionDecision** | `enrollmentId` unique (FK Enrollment), `outcome` (PROMOTED, REPEATED, GRADUATED, WITHDRAWN), `nextClassId?` (FK SchoolClass), `decidedById` (FK User), `appliedAt?` | PROMOTED and REPEATED have a next class (REPEATED defaults to the same class); GRADUATED and WITHDRAWN have none. Editable until the rollover sets `appliedAt`. Index (nextClassId). Added in BE-7 |
| **ImportBatch** | `type` (STUDENTS, TEACHERS), `status` (STAGED, COMMITTED, EXPIRED), `fileName`, `sheetName`, `rows jsonb?`, `summary jsonb`, `createdById`, `expiresAt`, `commitMode?`, `commitResult jsonb?`, `committedAt?`, `committedById?`, `credentialsAvailableUntil?`, `credentialsDownloadedAt?`, `credentialsDownloadedById?` | Index (status, expiresAt), (createdAt). `rows` holds personal data: set to null at `expiresAt` (24 h) for STAGED and COMMITTED batches (BE-3) |
| **AuditLog** | `at`, `actorUserId?`, `actorRole?`, `action`, `entityType`, `entityId?`, `before jsonb?`, `after jsonb?`, `ip?`, `requestId?`, `meta jsonb?` | Append only (ADR-0009) |
| **IdempotencyKey** | `key`, `userId`, `route`, `requestHash`, `responseStatus?`, `responseBody jsonb?`, `expiresAt` | Unique (userId, route, key). 24 h; deleted hourly by the maintenance job. Added in BE-3 |
| **SchoolSetting** | `key` unique, `value jsonb`, `updatedById?` | Typed keys in `packages/shared/src/settings.ts`; a key with no row uses its default. Internal keys: `school.logoKey` holds the logo's storage key (set by `PUT /settings/logo`); `reportCard.headSignatureKey` holds the head's signature storage key (set by `PUT /settings/head-signature`, ADR-0021). `reportCard.showPhoto` (default false, ADR-0023) puts `Student.photoKey`'s photo on report cards; it needed no migration |

## Website

| Table | Key columns | Notes |
|---|---|---|
| **NewsPost** | `title`, `slug` unique, `excerpt`, `body` (Markdown), `coverImageKey?`, `status` (DRAFT, PUBLISHED), `publishedAt?`, `authorId` | Added in BE-8 (migration `be8_news_and_enquiries`). The slug follows the title until the first publish, then never changes. `publishedAt` is set on the first publish and kept on unpublish. `coverImageKey` is `public/news/<uuid>.webp`. Index (`status`, `publishedAt`) |
| **Enquiry** | `parentName`, `phone` (E.164), `email?`, `childName?`, `classOfInterest?` (a class level), `message`, `status` (NEW, CONTACTED, CLOSED), `ipHash` | Added in BE-8. `ipHash` is an HMAC-SHA256 of the IP (keyed, so it cannot be reversed by trying every address). `email` is optional and never used to send anything (Haneef, 13 Dec 2026). Retain 12 months, then delete (daily `enquiries.expire` maintenance job) |
