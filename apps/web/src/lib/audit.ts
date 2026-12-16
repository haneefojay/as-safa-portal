import {
  ABSENT,
  type AuditAction,
  AuditAction as A,
  AuditEntity as E,
  SCORE_COMPONENTS,
} from '@asafa/shared';

/** Plain-English names for audit actions, for the filter and the log (ADR-0009). */
export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  [A.AUTH_LOGIN_SUCCESS]: 'Logged in',
  [A.AUTH_LOGIN_FAILED]: 'Failed login',
  [A.AUTH_LOCKOUT_CLEARED]: 'Login lockout cleared',
  [A.USER_CREATED]: 'Account created',
  [A.USER_PASSWORD_RESET]: 'Password reset',
  [A.USER_PASSWORD_CHANGED]: 'Password changed',
  [A.USER_REVOKED]: 'Access revoked',
  [A.USER_RESTORED]: 'Access restored',
  [A.ADMIN_CREATED]: 'Admin added',
  [A.ADMIN_UPDATED]: 'Admin renamed',
  [A.ADMIN_REVOKED]: 'Admin revoked',
  [A.STUDENT_UPDATED]: 'Student details changed',
  [A.STUDENT_LOGIN_ID_CHANGED]: 'Student Login ID changed',
  [A.STUDENT_DELETED]: 'Student record deleted',
  [A.TEACHER_UPDATED]: 'Teacher details changed',
  [A.ASSIGNMENT_CREATED]: 'Subject assigned',
  [A.ASSIGNMENT_ENDED]: 'Subject assignment ended',
  [A.CLASS_TEACHER_CHANGED]: 'Class teacher changed',
  [A.TERM_ACTIVATED]: 'Term made current',
  [A.CLASS_SUBJECTS_CHANGED]: 'Class subjects changed',
  [A.CLASS_DELETED]: 'Class deleted',
  [A.DEPARTMENT_DELETED]: 'Department deleted',
  [A.ENROLLMENT_CHANGED]: 'Class or department changed',
  [A.ENROLLMENT_SUBJECTS_CHANGED]: 'Student subjects changed',
  [A.SCORE_CHANGED]: 'Score changed',
  [A.COMMENT_CHANGED]: 'Comment changed',
  [A.CONDUCT_CHANGED]: 'Attendance and ratings changed',
  [A.SIGNATURE_CHANGED]: 'Signature changed',
  [A.RESULTS_PUBLISHED]: 'Results published',
  [A.RESULTS_UNPUBLISHED]: 'Results unpublished',
  [A.RESULTS_EDIT_WINDOW_GRANTED]: 'Past-term corrections allowed',
  [A.PROMOTION_RECORDED]: 'Promotion recorded',
  [A.PROMOTION_APPLIED]: 'Rollover applied',
  [A.ANNOUNCEMENT_SENT]: 'Announcement sent',
  [A.PARENT_LINK_RESENT]: 'Results link resent',
  [A.IMPORT_COMMITTED]: 'Import completed',
  [A.EXPORT_DOWNLOADED]: 'Export downloaded',
  [A.SETTINGS_CHANGED]: 'Settings changed',
  [A.NEWS_CREATED]: 'News post created',
  [A.NEWS_UPDATED]: 'News post edited',
  [A.NEWS_PUBLISHED]: 'News post published',
  [A.NEWS_UNPUBLISHED]: 'News post unpublished',
  [A.NEWS_DELETED]: 'News post deleted',
  [A.ENQUIRY_STATUS_CHANGED]: 'Enquiry status changed',
};

export function auditActionLabel(action: string): string {
  return (AUDIT_ACTION_LABELS as Record<string, string>)[action] ?? action;
}

/** Filter options: failed logins go to the server log only, never the table (ADR-0009). */
export const AUDIT_ACTION_OPTIONS = Object.entries(AUDIT_ACTION_LABELS)
  .filter(([action]) => action !== A.AUTH_LOGIN_FAILED)
  .map(([value, label]) => ({ value, label }))
  .sort((a, b) => a.label.localeCompare(b.label));

export type AuditChange = { label: string; before: string; after: string; changed: boolean };

const SCORE_LABELS = { test1: 'Test 1', test2: 'Test 2', exam: 'Exam' } as const;
const NOT_ENTERED = '–';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** `displayName` → `Display name`; `parentPhone` → `Parent phone`. */
function fieldLabel(key: string): string {
  const words = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'empty';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (Array.isArray(value)) return value.length ? value.map(formatValue).join(', ') : 'none';
  return JSON.stringify(value);
}

/** One score component, as a teacher would write it: a number, ABS, or – for not entered. */
function scoreValue(row: Record<string, unknown> | null, component: string): string {
  if (!row) return NOT_ENTERED;
  if (row[`${component}Absent`] === true) return ABSENT;
  const value = row[component];
  if (value === ABSENT || typeof value === 'number') return String(value);
  return NOT_ENTERED;
}

/**
 * `score.changed` (ADR-0009: before/after of the three components): every component, so the
 * reader sees the whole score with the changed ones marked. Accepts `ABS` either as the value or
 * as a `test1Absent` flag, as the score sheet stores it.
 */
function scoreChanges(before: unknown, after: unknown): AuditChange[] {
  const from = isRecord(before) ? before : null;
  const to = isRecord(after) ? after : null;
  return SCORE_COMPONENTS.map((component) => {
    const was = scoreValue(from, component);
    const now = scoreValue(to, component);
    return { label: SCORE_LABELS[component], before: was, after: now, changed: was !== now };
  });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Record ids mean nothing to a reader; the entry's target line links to the record instead. */
function isIdOnly(value: unknown): boolean {
  return value == null || (typeof value === 'string' && UUID.test(value));
}

/** Fields whose value changed; a created record lists everything it was given. */
function fieldChanges(before: unknown, after: unknown): AuditChange[] {
  const from = isRecord(before) ? before : {};
  const to = isRecord(after) ? after : {};
  const keys = [...new Set([...Object.keys(from), ...Object.keys(to)])];
  return keys
    .filter((key) => JSON.stringify(from[key]) !== JSON.stringify(to[key]))
    .filter((key) => !(isIdOnly(from[key]) && isIdOnly(to[key])))
    .map((key) => ({
      label: fieldLabel(key),
      before: key in from ? formatValue(from[key]) : '',
      after: key in to ? formatValue(to[key]) : '',
      changed: true,
    }));
}

/** What an audit entry changed, in rows a person can read. Empty when it recorded no values. */
export function auditChanges(entry: {
  action: string;
  before: unknown;
  after: unknown;
}): AuditChange[] {
  if (entry.before == null && entry.after == null) return [];
  return entry.action === A.SCORE_CHANGED
    ? scoreChanges(entry.before, entry.after)
    : fieldChanges(entry.before, entry.after);
}

const ENTITY_LABELS: Record<string, string> = {
  [E.USER]: 'Account',
  [E.STUDENT]: 'Student',
  [E.TEACHER]: 'Teacher',
  [E.TERM]: 'Term',
  [E.SCHOOL_CLASS]: 'Class',
  [E.DEPARTMENT]: 'Department',
  [E.TEACHING_ASSIGNMENT]: 'Subject assignment',
  [E.CLASS_TEACHER_ASSIGNMENT]: 'Class teacher',
  [E.ENROLLMENT]: 'Class enrolment',
  [E.IMPORT_BATCH]: 'Import',
  [E.SCHOOL_SETTING]: 'School setting',
  [E.GRADE_BAND]: 'Grade bands',
  [E.RESULT]: 'Score',
  [E.TERM_COMMENT]: 'Report comment',
  [E.RESULT_PUBLICATION]: 'Class results',
  [E.PARENT_LINK]: 'Parent results link',
  [E.ANNOUNCEMENT]: 'Announcement',
  [E.DATA_EXPORT]: 'Full data export',
};

/**
 * What kind of record an entry was about, with a link where the record has a page. The API sends
 * the record's name separately (`entityLabel`).
 */
export function auditTarget(entry: { entityType: string; entityId: string | null }): {
  label: string;
  href: string | null;
} {
  const label = ENTITY_LABELS[entry.entityType] ?? entry.entityType;
  const id = entry.entityId && UUID.test(entry.entityId) ? entry.entityId : null;
  if (id && entry.entityType === E.STUDENT) return { label, href: `/admin/students/${id}` };
  if (id && entry.entityType === E.TEACHER) return { label, href: `/admin/teachers/${id}` };
  return { label, href: null };
}
