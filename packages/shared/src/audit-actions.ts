/**
 * Audit actions (ADR-0009). `admin.updated` was added for `PATCH /admins/:id` with Haneef's
 * approval (3 Dec 2026); `term.activated`, `enrollment.changed` and `classSubjects.changed`
 * for BE-2 (4 Dec 2026); `results.editWindow.granted` for BE-4.5 (4 Dec 2026);
 * `parentLink.resent` for BE-6.2 (5 Dec 2026); `promotion.applied` for BE-7.2 (5 Dec 2026);
 * `conduct.changed` and `signature.changed` for the school's report card template (13 Dec 2026);
 * `news.created`, `news.updated`, `news.published`, `news.unpublished`, `news.deleted` and
 * `enquiry.statusChanged` for BE-8 (13 Dec 2026); `student.deleted` for permanent deletes of
 * records added by mistake (ADR-0024, Haneef, 16 Dec 2026); `class.deleted` and
 * `department.deleted` for classes and departments added by mistake (ADR-0025, Haneef, 16 Dec 2026).
 * Feature phases
 * use only these strings.
 */
export const AuditAction = {
  AUTH_LOGIN_SUCCESS: 'auth.login.success',
  AUTH_LOGIN_FAILED: 'auth.login.failed', // pino only, never the table
  AUTH_LOCKOUT_CLEARED: 'auth.lockout.cleared',
  USER_CREATED: 'user.created',
  USER_PASSWORD_RESET: 'user.password.reset',
  USER_PASSWORD_CHANGED: 'user.password.changed',
  USER_REVOKED: 'user.revoked',
  USER_RESTORED: 'user.restored',
  ADMIN_CREATED: 'admin.created',
  ADMIN_UPDATED: 'admin.updated',
  ADMIN_REVOKED: 'admin.revoked',
  STUDENT_UPDATED: 'student.updated',
  STUDENT_LOGIN_ID_CHANGED: 'student.loginId.changed',
  STUDENT_DELETED: 'student.deleted',
  TEACHER_UPDATED: 'teacher.updated',
  ASSIGNMENT_CREATED: 'assignment.created',
  ASSIGNMENT_ENDED: 'assignment.ended',
  CLASS_TEACHER_CHANGED: 'classTeacher.changed',
  TERM_ACTIVATED: 'term.activated',
  CLASS_SUBJECTS_CHANGED: 'classSubjects.changed',
  CLASS_DELETED: 'class.deleted',
  DEPARTMENT_DELETED: 'department.deleted',
  ENROLLMENT_CHANGED: 'enrollment.changed',
  ENROLLMENT_SUBJECTS_CHANGED: 'enrollment.subjects.changed',
  SCORE_CHANGED: 'score.changed',
  COMMENT_CHANGED: 'comment.changed',
  CONDUCT_CHANGED: 'conduct.changed',
  SIGNATURE_CHANGED: 'signature.changed',
  RESULTS_PUBLISHED: 'results.published',
  RESULTS_UNPUBLISHED: 'results.unpublished',
  RESULTS_EDIT_WINDOW_GRANTED: 'results.editWindow.granted',
  PROMOTION_RECORDED: 'promotion.recorded',
  PROMOTION_APPLIED: 'promotion.applied',
  ANNOUNCEMENT_SENT: 'announcement.sent',
  PARENT_LINK_RESENT: 'parentLink.resent',
  IMPORT_COMMITTED: 'import.committed',
  EXPORT_DOWNLOADED: 'export.downloaded',
  SETTINGS_CHANGED: 'settings.changed',
  NEWS_CREATED: 'news.created',
  NEWS_UPDATED: 'news.updated',
  NEWS_PUBLISHED: 'news.published',
  NEWS_UNPUBLISHED: 'news.unpublished',
  NEWS_DELETED: 'news.deleted',
  ENQUIRY_STATUS_CHANGED: 'enquiry.statusChanged',
} as const;

export type AuditAction = (typeof AuditAction)[keyof typeof AuditAction];

export const AUDIT_ACTIONS: readonly AuditAction[] = Object.values(AuditAction);

/** Entity types used in `AuditLog.entityType`. */
export const AuditEntity = {
  USER: 'User',
  STUDENT: 'Student',
  TEACHER: 'Teacher',
  TERM: 'Term',
  SCHOOL_CLASS: 'SchoolClass',
  DEPARTMENT: 'Department',
  TEACHING_ASSIGNMENT: 'TeachingAssignment',
  CLASS_TEACHER_ASSIGNMENT: 'ClassTeacherAssignment',
  ENROLLMENT: 'Enrollment',
  IMPORT_BATCH: 'ImportBatch',
  SCHOOL_SETTING: 'SchoolSetting',
  GRADE_BAND: 'GradeBand',
  RESULT: 'Result',
  TERM_COMMENT: 'TermComment',
  RESULT_PUBLICATION: 'ResultPublication',
  PARENT_LINK: 'ParentLink',
  ANNOUNCEMENT: 'Announcement',
  PROMOTION_DECISION: 'PromotionDecision',
  ACADEMIC_SESSION: 'AcademicSession',
  NEWS_POST: 'NewsPost',
  ENQUIRY: 'Enquiry',
  /** BE-9.3: the full data export; `entityId` is the job id. */
  DATA_EXPORT: 'DataExport',
} as const;

export type AuditEntity = (typeof AuditEntity)[keyof typeof AuditEntity];
