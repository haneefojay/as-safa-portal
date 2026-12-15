import {
  ErrorCode,
  isSubjectSelectionLevel,
  type ClassLevel,
  type ResultsLockReason,
} from '@asafa/shared';
import { type Prisma } from '../../generated/prisma/client';
import { AppException } from '../../infra/http/app.exception';
import { type PrismaService, type Tx } from '../../infra/prisma/prisma.service';

type Db = PrismaService | Tx;

/** Same as PolicyService's notFound (not imported, to keep the two files independent). */
const notFound = () => new AppException(404, ErrorCode.NOT_FOUND, 'Not found.');

/**
 * Shared lookups for every results feature (BE-4): the term, the class roster with the
 * subjects each student offers, the lock state, and the per-(class, term) advisory lock.
 */

export interface TermScope {
  id: string;
  name: string;
  number: number;
  sessionId: string;
  sessionName: string;
  isActive: boolean;
  nextTermBegins: Date | null;
  /** "Times school opened" (attendance); null until an Admin sets it. */
  daysOpened: number | null;
}

export async function loadTerm(db: Db, termId: string): Promise<TermScope> {
  const term = await db.term.findUnique({ where: { id: termId }, include: { session: true } });
  if (!term) throw notFound();
  return {
    id: term.id,
    name: term.name,
    number: term.number,
    sessionId: term.sessionId,
    sessionName: term.session.name,
    isActive: term.isActive,
    nextTermBegins: term.nextTermBegins,
    daysOpened: term.daysOpened,
  };
}

/**
 * Who is on a class's roster for a term (Q30, Haneef 5 Dec 2026). Withdrawn students are left
 * out, except in a term where they already have a published report card: published history,
 * positions and class averages never change because a student left later.
 */
export function onTermRoster(termId: string) {
  return {
    OR: [
      { student: { status: { not: 'WITHDRAWN' as const } } },
      { snapshots: { some: { termId } } },
    ],
  } satisfies Prisma.EnrollmentWhereInput;
}

export interface RosterSubject {
  subjectId: string;
  name: string;
  sortOrder: number;
}

export interface RosterStudent {
  enrollmentId: string;
  studentId: string;
  admissionNumber: string;
  firstName: string;
  middleName: string | null;
  lastName: string;
  /** The student's photo in file storage (ADR-0018), or null. */
  photoKey: string | null;
  /** Subjects offered, in report card order (ADR-0008: SS chooses, others take all). */
  subjectIds: string[];
}

export interface ClassRoster {
  classId: string;
  className: string;
  level: ClassLevel;
  sessionId: string;
  /** The class's subjects in report card order. */
  subjects: RosterSubject[];
  /** Enrolled students, surname order. Withdrawn students only where published (onTermRoster). */
  students: RosterStudent[];
}

/** The class in a term's session with its subjects and students. Unknown class → 404. */
export async function loadClassRoster(
  db: Db,
  classId: string,
  term: { id: string; sessionId: string },
): Promise<ClassRoster> {
  const sessionId = term.sessionId;
  const schoolClass = await db.schoolClass.findUnique({ where: { id: classId } });
  if (!schoolClass) throw notFound();
  const [classSubjects, enrollments] = await Promise.all([
    db.classSubject.findMany({
      where: { classId, sessionId },
      include: { subject: true },
      orderBy: [{ sortOrder: 'asc' }, { subject: { name: 'asc' } }],
    }),
    db.enrollment.findMany({
      where: { classId, sessionId, ...onTermRoster(term.id) },
      include: { student: true, subjects: true },
      orderBy: [{ student: { lastName: 'asc' } }, { student: { firstName: 'asc' } }, { id: 'asc' }],
    }),
  ]);
  const subjects = classSubjects.map((cs) => ({
    subjectId: cs.subjectId,
    name: cs.subject.name,
    sortOrder: cs.sortOrder,
  }));
  const choosing = isSubjectSelectionLevel(schoolClass.level);
  return {
    classId,
    className: schoolClass.name,
    level: schoolClass.level,
    sessionId,
    subjects,
    students: enrollments.map((e) => {
      const chosen = new Set(e.subjects.map((s) => s.subjectId));
      return {
        enrollmentId: e.id,
        studentId: e.studentId,
        admissionNumber: e.student.admissionNumber,
        firstName: e.student.firstName,
        middleName: e.student.middleName,
        lastName: e.student.lastName,
        photoKey: e.student.photoKey,
        subjectIds: subjects.map((s) => s.subjectId).filter((id) => !choosing || chosen.has(id)),
      };
    }),
  };
}

export interface LockState {
  locked: boolean;
  reason: ResultsLockReason | null;
}

/** The parts of `ResultPublication` that decide locking. No row = never published. */
export interface PublicationLock {
  status: 'PUBLISHED' | 'UNPUBLISHED';
  editableUntil: Date | null;
}

export async function loadPublication(
  db: Db,
  scope: { classId: string; termId: string },
): Promise<PublicationLock | null> {
  return db.resultPublication.findUnique({
    // Pick the two keys: callers pass wider scopes (e.g. with subjectId).
    where: { classId_termId: { classId: scope.classId, termId: scope.termId } },
    select: { status: true, editableUntil: true },
  });
}

/**
 * Whether results of a class for a term can be edited (ADR-0010): never while published;
 * otherwise in the active term, or in a past term during an Admin's edit window.
 */
export function lockState(
  term: Pick<TermScope, 'isActive'>,
  publication: PublicationLock | null,
  now: Date = new Date(),
): LockState {
  if (publication?.status === 'PUBLISHED') return { locked: true, reason: 'PUBLISHED' };
  const windowOpen = publication?.editableUntil != null && publication.editableUntil > now;
  if (!term.isActive && !windowOpen) return { locked: true, reason: 'TERM_NOT_ACTIVE' };
  return { locked: false, reason: null };
}

const LOCK_MESSAGES: Record<ResultsLockReason, string> = {
  PUBLISHED: 'These results are published. Ask an Admin to unpublish them to make changes.',
  TERM_NOT_ACTIVE: 'This term is closed. Ask an Admin if a correction is needed.',
};

export function resultsLocked(reason: ResultsLockReason): AppException {
  return new AppException(423, ErrorCode.RESULTS_LOCKED, LOCK_MESSAGES[reason], [
    { path: ['lockedReason'], message: reason },
  ]);
}

/**
 * Transaction advisory lock for one class and term. Score and comment saves take it shared;
 * publish and unpublish take it exclusive, so no save lands between a publish's completeness
 * check and its snapshot.
 */
export async function lockClassTerm(
  tx: Tx,
  scope: { classId: string; termId: string },
  mode: 'shared' | 'exclusive',
): Promise<void> {
  const key = `results:${scope.classId}:${scope.termId}`;
  if (mode === 'shared') {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(hashtextextended(${key}, 0))`;
  } else {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
  }
}

/** Prisma `where` for a complete result: every component scored or ABS (Q13). */
export const COMPLETE_RESULT = {
  AND: [
    { OR: [{ test1: { not: null } }, { test1Absent: true }] },
    { OR: [{ test2: { not: null } }, { test2Absent: true }] },
    { OR: [{ exam: { not: null } }, { examAbsent: true }] },
  ],
};

/** Live (not soft-deleted) results of the roster's students for a term. */
export async function loadClassResults(
  db: Db,
  roster: ClassRoster,
  termId: string,
): Promise<
  {
    enrollmentId: string;
    subjectId: string;
    test1: number | null;
    test2: number | null;
    exam: number | null;
    test1Absent: boolean;
    test2Absent: boolean;
    examAbsent: boolean;
  }[]
> {
  return db.result.findMany({
    where: {
      termId,
      deletedAt: null,
      enrollmentId: { in: roster.students.map((s) => s.enrollmentId) },
    },
    select: {
      enrollmentId: true,
      subjectId: true,
      test1: true,
      test2: true,
      exam: true,
      test1Absent: true,
      test2Absent: true,
      examAbsent: true,
    },
  });
}

/**
 * The report card a student may see for a term (ADR-0010): their snapshot of the current
 * version of a PUBLISHED publication. Null when unpublished, never published, or when the
 * student was not in the latest publish (e.g. withdrawn before a republish).
 */
export async function loadCurrentSnapshot(
  db: Db,
  scope: { enrollmentId: string; termId: string },
): Promise<{ payload: unknown; publicationId: string; version: number; publishedAt: Date } | null> {
  const row = await db.reportCardSnapshot.findFirst({
    where: { enrollmentId: scope.enrollmentId, termId: scope.termId },
    orderBy: { version: 'desc' },
    select: {
      payload: true,
      publicationId: true,
      version: true,
      publication: { select: { status: true, version: true, publishedAt: true } },
    },
  });
  const publication = row?.publication;
  if (!row || publication?.status !== 'PUBLISHED' || publication.version !== row.version) {
    return null;
  }
  return {
    payload: row.payload,
    publicationId: row.publicationId,
    version: row.version,
    // Set on every PUBLISHED row (ResultPublication_published_check).
    publishedAt: publication.publishedAt ?? new Date(0),
  };
}
