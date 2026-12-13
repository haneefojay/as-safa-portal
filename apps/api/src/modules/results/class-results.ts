import {
  computeTotal,
  type GradeBand,
  gradeFor,
  isComplete,
  rankCompetition,
  roundHalfUp,
  type ScoreRow,
  type StoredScores,
  studentAverage,
  toScoreRow,
} from '@asafa/shared';
import { type ClassRoster } from './results-scope';

/**
 * Pure results arithmetic for one class and term (ADR-0010, Q8, Q13). The single place that
 * turns Result rows into totals, grades, averages and positions: score sheets, comments,
 * review, report cards and (BE-5) the broadsheet all read it.
 *
 * - A subject's total counts ABS as 0. Grade only when the subject is complete.
 * - A student's average is the mean of their **complete** subject totals (2 dp, half-up).
 * - Position: competition ranking by average among students with every offered subject
 *   complete; anyone else gets `null`.
 * - Class average per subject: mean of the complete totals in that subject.
 * - Subject position: competition ranking by total among the students offering the subject who
 *   are complete in it (the school's template, 13 Dec 2026); anyone else gets `null`.
 */

export interface ResultRecord extends StoredScores {
  enrollmentId: string;
  subjectId: string;
}

export interface SubjectResult {
  subjectId: string;
  name: string;
  scores: ScoreRow;
  /** Null until complete (prints as "—"). */
  total: number | null;
  /** Sum of what has been entered so far (score sheets show it while typing). */
  partialTotal: number;
  complete: boolean;
  grade: string | null;
  remark: string | null;
  /** Position in the subject; null when incomplete. */
  position: number | null;
}

export interface StudentResults {
  enrollmentId: string;
  subjects: SubjectResult[];
  completeSubjects: number;
  offeredSubjects: number;
  /** Names of offered subjects that are not complete. */
  missingSubjects: string[];
  allComplete: boolean;
  totalObtained: number;
  average: number | null;
  position: number | null;
}

export interface ClassResults {
  students: Map<string, StudentResults>;
  /** Subject id → class average of complete totals (null if none). */
  subjectAverages: Map<string, number | null>;
  /** Students ranked (every offered subject complete). */
  rankedCount: number;
}

export function computeClassResults(
  roster: ClassRoster,
  results: readonly ResultRecord[],
  bands: readonly GradeBand[],
): ClassResults {
  const byKey = new Map(results.map((r) => [`${r.enrollmentId}:${r.subjectId}`, r]));
  const subjectNames = new Map(roster.subjects.map((s) => [s.subjectId, s.name]));
  const subjectTotals = new Map<string, number[]>(roster.subjects.map((s) => [s.subjectId, []]));

  const students = roster.students.map((student): StudentResults => {
    const subjects = student.subjectIds.map((subjectId): SubjectResult => {
      const record = byKey.get(`${student.enrollmentId}:${subjectId}`);
      const scores: ScoreRow = record
        ? toScoreRow(record)
        : { test1: null, test2: null, exam: null };
      const complete = isComplete(scores);
      const partialTotal = computeTotal(scores);
      const grade = complete ? gradeFor(partialTotal, bands) : null;
      if (complete) subjectTotals.get(subjectId)?.push(partialTotal);
      return {
        subjectId,
        name: subjectNames.get(subjectId) ?? '',
        scores,
        total: complete ? partialTotal : null,
        partialTotal,
        complete,
        grade: grade?.grade ?? null,
        remark: grade?.remark ?? null,
        position: null,
      };
    });
    const completeTotals = subjects.flatMap((s) => (s.total === null ? [] : [s.total]));
    const allComplete = subjects.length > 0 && completeTotals.length === subjects.length;
    return {
      enrollmentId: student.enrollmentId,
      subjects,
      completeSubjects: completeTotals.length,
      offeredSubjects: subjects.length,
      missingSubjects: subjects.filter((s) => !s.complete).map((s) => s.name),
      allComplete,
      totalObtained: completeTotals.reduce((sum, t) => sum + t, 0),
      average: studentAverage(completeTotals),
      position: null,
    };
  });

  const ranked = rankCompetition(students, (s) => (s.allComplete ? s.average : null));
  for (const { item, position } of ranked) item.position = position;

  const bySubject = new Map<string, SubjectResult[]>();
  for (const student of students) {
    for (const subject of student.subjects) {
      const list = bySubject.get(subject.subjectId) ?? [];
      list.push(subject);
      bySubject.set(subject.subjectId, list);
    }
  }
  for (const entries of bySubject.values()) {
    for (const { item, position } of rankCompetition(entries, (s) => s.total)) {
      item.position = position;
    }
  }

  const subjectAverages = new Map<string, number | null>();
  for (const [subjectId, totals] of subjectTotals) {
    subjectAverages.set(
      subjectId,
      totals.length === 0
        ? null
        : roundHalfUp(totals.reduce((a, b) => a + b, 0) / totals.length, 2),
    );
  }

  return {
    students: new Map(students.map((s) => [s.enrollmentId, s])),
    subjectAverages,
    rankedCount: students.filter((s) => s.position !== null).length,
  };
}

export interface Progress {
  complete: number;
  total: number;
  percent: number;
}

export const progress = (complete: number, total: number): Progress => ({
  complete,
  total,
  percent: total === 0 ? 0 : Math.floor((complete * 100) / total),
});

export interface ClassCompleteness {
  scores: Progress;
  comments: Progress;
  /** Students with every trait and the days present filled in. */
  conduct: Progress;
  /** Something entered (a score component or a comment). */
  started: boolean;
  /**
   * At least one student, every offered subject complete, every class teacher comment written
   * and every student's conduct and attendance filled in. Class-level blockers (signatures,
   * days opened) are checked separately (`publishBlockers`).
   */
  ready: boolean;
  students: Map<string, StudentCompleteness>;
}

export interface StudentCompleteness {
  complete: boolean;
  missingSubjects: string[];
  missingComment: boolean;
  missingConduct: boolean;
}

/** Publish preconditions (ADR-0010) and the review's progress figures. */
export function classCompleteness(
  computed: ClassResults,
  commented: ReadonlySet<string>,
  anyResultEntered: boolean,
  conductDone: ReadonlySet<string>,
): ClassCompleteness {
  let scoresComplete = 0;
  let scoresTotal = 0;
  let commentsComplete = 0;
  let conductComplete = 0;
  const students = new Map<string, StudentCompleteness>();
  for (const s of computed.students.values()) {
    scoresComplete += s.completeSubjects;
    scoresTotal += s.offeredSubjects;
    const hasComment = commented.has(s.enrollmentId);
    if (hasComment) commentsComplete += 1;
    const hasConduct = conductDone.has(s.enrollmentId);
    if (hasConduct) conductComplete += 1;
    students.set(s.enrollmentId, {
      complete: s.allComplete && hasComment && hasConduct,
      missingSubjects: s.missingSubjects,
      missingComment: !hasComment,
      missingConduct: !hasConduct,
    });
  }
  const count = computed.students.size;
  return {
    scores: progress(scoresComplete, scoresTotal),
    comments: progress(commentsComplete, count),
    conduct: progress(conductComplete, count),
    started: anyResultEntered || commentsComplete > 0,
    ready: count > 0 && [...students.values()].every((s) => s.complete),
    students,
  };
}
