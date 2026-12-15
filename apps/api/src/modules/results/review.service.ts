import { Injectable } from '@nestjs/common';
import { type ClassResultsStatus, type ClassReview, type ResultsOverview } from '@asafa/shared';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { personName } from '../academic/academic.util';
import { type ClassReportCards, ReportCardService } from '../report-cards/report-card.service';
import { classCompleteness, type ClassCompleteness } from './class-results';
import { loadTerm, type TermScope } from './results-scope';

const termOf = (term: TermScope) => ({
  id: term.id,
  name: term.name,
  sessionName: term.sessionName,
  isActive: term.isActive,
});

/**
 * Overview status: PUBLISHED wins; otherwise from completeness. A class with every student
 * complete but a class-level blocker (signatures, days opened) is not READY.
 */
export function statusOf(
  completeness: ClassCompleteness,
  published: boolean,
  blockers = 0,
): ClassResultsStatus {
  if (published) return 'PUBLISHED';
  if (completeness.ready && blockers === 0) return 'READY';
  return completeness.started ? 'IN_PROGRESS' : 'NOT_STARTED';
}

export const completenessOf = (data: ClassReportCards): ClassCompleteness =>
  classCompleteness(data.computed, data.commented, data.anyResultEntered, data.conductDone);

/** Admin review (BE-4.4): what is missing, per class and per subject. */
@Injectable()
export class ReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reportCards: ReportCardService,
  ) {}

  /** Every active class of the term's session. */
  async overview(termId: string): Promise<ResultsOverview> {
    const term = await loadTerm(this.prisma, termId);
    const classes = await this.prisma.schoolClass.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: { id: true },
    });
    const published = await this.publishedClasses(termId);
    const items = [];
    // One class at a time: a few small queries each, gentle on the small VPS.
    for (const { id } of classes) {
      const data = await this.reportCards.buildClassViewModels(id, termId);
      const completeness = completenessOf(data);
      const status = statusOf(completeness, published.has(id), data.blockers.length);
      items.push({
        classId: id,
        className: data.roster.className,
        classLevel: data.roster.level,
        students: data.roster.students.length,
        subjects: data.roster.subjects.length,
        scores: completeness.scores,
        comments: completeness.comments,
        conduct: completeness.conduct,
        blockers: data.blockers.length,
        status,
        readyToPublish: status === 'READY',
      });
    }
    return { term: termOf(term), items };
  }

  async classReview(classId: string, termId: string): Promise<ClassReview> {
    const data = await this.reportCards.buildClassViewModels(classId, termId);
    const completeness = completenessOf(data);
    const published = (await this.publishedClasses(termId)).has(classId);
    const status = statusOf(completeness, published, data.blockers.length);
    return {
      classId,
      className: data.roster.className,
      classLevel: data.roster.level,
      term: termOf(data.term),
      status,
      readyToPublish: status === 'READY',
      scores: completeness.scores,
      comments: completeness.comments,
      conduct: completeness.conduct,
      blockers: published ? [] : data.blockers,
      photosShown: data.photosShown,
      subjects: await this.subjects(data),
      students: data.roster.students.map((s) => {
        const c = completeness.students.get(s.enrollmentId);
        const r = data.computed.students.get(s.enrollmentId);
        return {
          ...nameOf(s),
          studentId: s.studentId,
          hasPhoto: s.photoKey !== null,
          complete: c?.complete ?? false,
          missingSubjects: c?.missingSubjects ?? [],
          missingComment: c?.missingComment ?? true,
          missingConduct: c?.missingConduct ?? true,
          average: r?.average ?? null,
          position: r?.position ?? null,
        };
      }),
    };
  }

  private async publishedClasses(termId: string): Promise<Set<string>> {
    const rows = await this.prisma.resultPublication.findMany({
      where: { termId, status: 'PUBLISHED' },
      select: { classId: true },
    });
    return new Set(rows.map((r) => r.classId));
  }

  private async subjects(data: ClassReportCards): Promise<ClassReview['subjects']> {
    const assignments = await this.prisma.teachingAssignment.findMany({
      where: { classId: data.roster.classId, sessionId: data.term.sessionId, endedAt: null },
      include: { teacher: true },
    });
    const teacherOf = new Map(assignments.map((a) => [a.subjectId, a.teacher]));
    return data.roster.subjects.map((subject) => {
      const offering = data.roster.students.filter((s) => s.subjectIds.includes(subject.subjectId));
      const missing = offering.filter(
        (s) =>
          !data.computed.students
            .get(s.enrollmentId)
            ?.subjects.find((r) => r.subjectId === subject.subjectId)?.complete,
      );
      const teacher = teacherOf.get(subject.subjectId);
      return {
        subjectId: subject.subjectId,
        name: subject.name,
        teacher: teacher ? { name: personName(teacher), phone: teacher.phone } : null,
        entered: offering.length - missing.length,
        total: offering.length,
        missing: missing.map(nameOf),
      };
    });
  }
}

const nameOf = (s: {
  enrollmentId: string;
  admissionNumber: string;
  firstName: string;
  middleName: string | null;
  lastName: string;
}) => ({
  enrollmentId: s.enrollmentId,
  admissionNumber: s.admissionNumber,
  firstName: s.firstName,
  middleName: s.middleName,
  lastName: s.lastName,
});
