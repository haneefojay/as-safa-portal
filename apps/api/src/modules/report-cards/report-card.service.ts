import { Injectable } from '@nestjs/common';
import {
  type GradeBand,
  MAX_TOTAL,
  type PublicSchool,
  type ReportCard,
  type Settings,
} from '@asafa/shared';
import { PrismaService, type Tx } from '../../infra/prisma/prisma.service';
import { toDateStringOrNull } from '../academic/academic.util';
import { notFound } from '../auth/policy.service';
import { computeClassResults, type ClassResults } from '../results/class-results';
import {
  type ClassRoster,
  loadClassResults,
  loadCurrentSnapshot,
  loadClassRoster,
  loadTerm,
  type RosterStudent,
  type TermScope,
} from '../results/results-scope';
import { GradeBandsService } from '../settings/grade-bands.service';
import { SettingsService } from '../settings/settings.service';

type Db = PrismaService | Tx;

export interface ClassReportCards {
  term: TermScope;
  roster: ClassRoster;
  computed: ClassResults;
  /** Enrollment id → class teacher comment present. */
  commented: Set<string>;
  anyResultEntered: boolean;
  cards: Map<string, ReportCard>;
}

/** A card and, when it is a published snapshot, the publication version it belongs to. */
export interface SourcedReportCard {
  card: ReportCard;
  published: { publicationId: string; version: number } | null;
}

interface CardContext {
  term: TermScope;
  roster: ClassRoster;
  computed: ClassResults;
  bands: readonly GradeBand[];
  settings: Settings;
  school: PublicSchool;
  comments: Map<string, { classTeacherComment: string | null; principalComment: string | null }>;
  generatedAt: Date;
}

/** Pure: one student's report card from the class computation (ADR-0010). */
export function toReportCard(ctx: CardContext, student: RosterStudent): ReportCard {
  const { settings } = ctx;
  const show = {
    position: settings['reportCard.showPosition'],
    classAverage: settings['reportCard.showClassAverage'],
    grade: settings['reportCard.showGrade'],
    principalComment: settings['reportCard.showPrincipalComment'],
  };
  const result = ctx.computed.students.get(student.enrollmentId);
  const comment = ctx.comments.get(student.enrollmentId);
  return {
    schemaVersion: 1,
    status: 'DRAFT',
    school: ctx.school,
    term: {
      id: ctx.term.id,
      name: ctx.term.name,
      sessionName: ctx.term.sessionName,
      nextTermBegins: toDateStringOrNull(ctx.term.nextTermBegins),
    },
    class: { id: ctx.roster.classId, name: ctx.roster.className, level: ctx.roster.level },
    student: {
      enrollmentId: student.enrollmentId,
      surname: student.lastName,
      otherNames: [student.firstName, student.middleName].filter(Boolean).join(' '),
      admissionNumber: student.admissionNumber,
    },
    subjects: (result?.subjects ?? []).map((s) => ({
      subjectId: s.subjectId,
      name: s.name,
      test1: s.scores.test1,
      test2: s.scores.test2,
      exam: s.scores.exam,
      total: s.total,
      grade: show.grade ? s.grade : null,
      remark: show.grade ? s.remark : null,
      classAverage: show.classAverage
        ? (ctx.computed.subjectAverages.get(s.subjectId) ?? null)
        : null,
    })),
    summary: {
      subjectsOffered: result?.offeredSubjects ?? 0,
      subjectsComplete: result?.completeSubjects ?? 0,
      totalObtained: result?.totalObtained ?? 0,
      totalPossible: (result?.offeredSubjects ?? 0) * MAX_TOTAL,
      average: result?.average ?? null,
      position: show.position ? (result?.position ?? null) : null,
      outOf: ctx.roster.students.length,
      complete: result?.allComplete ?? false,
    },
    gradeKey: ctx.bands.map((b) => ({ ...b })),
    comments: {
      classTeacher: comment?.classTeacherComment ?? null,
      principal: show.principalComment ? (comment?.principalComment ?? null) : null,
    },
    show,
    generatedAt: ctx.generatedAt.toISOString(),
    publication: null,
  };
}

/**
 * ReportCardService (BE-4.4) is the **single** place that assembles report card data. BE-5
 * renderers and the BE-6 parent page use it, or the snapshot it produced at publish time.
 */
@Injectable()
export class ReportCardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bands: GradeBandsService,
    private readonly settings: SettingsService,
  ) {}

  /** Every student of a class for a term, computed live (ranking needs the whole class). */
  async buildClassViewModels(
    classId: string,
    termId: string,
    db: Db = this.prisma,
  ): Promise<ClassReportCards> {
    const term = await loadTerm(db, termId);
    const roster = await loadClassRoster(db, classId, term.sessionId);
    const [results, bands, settings, school, commentRows] = await Promise.all([
      loadClassResults(db, roster, termId),
      this.bands.forLevel(roster.level, db),
      this.settings.getAll(db),
      this.settings.publicSchool(),
      db.termComment.findMany({
        where: { termId, enrollmentId: { in: roster.students.map((s) => s.enrollmentId) } },
      }),
    ]);
    const computed = computeClassResults(roster, results, bands);
    const comments = new Map(commentRows.map((c) => [c.enrollmentId, c]));
    const ctx: CardContext = {
      term,
      roster,
      computed,
      bands,
      settings,
      school,
      comments,
      generatedAt: new Date(),
    };
    return {
      term,
      roster,
      computed,
      commented: new Set(
        commentRows.filter((c) => c.classTeacherComment).map((c) => c.enrollmentId),
      ),
      anyResultEntered: results.some(
        (r) =>
          r.test1 !== null ||
          r.test2 !== null ||
          r.exam !== null ||
          r.test1Absent ||
          r.test2Absent ||
          r.examAbsent,
      ),
      cards: new Map(roster.students.map((s) => [s.enrollmentId, toReportCard(ctx, s)])),
    };
  }

  /**
   * The card to show: the published snapshot while the class is published (it never changes
   * until unpublished), otherwise computed live. Callers check access first.
   */
  async viewModel(enrollmentId: string, termId: string): Promise<ReportCard> {
    return (await this.current(enrollmentId, termId)).card;
  }

  /** As `viewModel`, saying which published version it came from (null when live). */
  async current(enrollmentId: string, termId: string): Promise<SourcedReportCard> {
    const snapshot = await loadCurrentSnapshot(this.prisma, { enrollmentId, termId });
    if (snapshot) {
      return {
        card: snapshot.payload as ReportCard, // Written from reportCardSchema at publish.
        published: { publicationId: snapshot.publicationId, version: snapshot.version },
      };
    }
    return { card: await this.buildViewModel(enrollmentId, termId), published: null };
  }

  /**
   * Every card of a class for printing (BE-5.2), in roster order. While the class is published,
   * each student's published snapshot; a student without one (enrolled since) and every card of
   * an unpublished class is computed live, so it prints as a draft.
   */
  async classCardsForPrint(
    classId: string,
    termId: string,
    db: Db = this.prisma,
  ): Promise<SourcedReportCard[]> {
    const live = await this.buildClassViewModels(classId, termId, db);
    const publication = await db.resultPublication.findUnique({
      where: { classId_termId: { classId, termId } },
      select: { id: true, status: true, version: true },
    });
    const snapshots =
      publication?.status === 'PUBLISHED'
        ? await db.reportCardSnapshot.findMany({
            where: { publicationId: publication.id, version: publication.version },
            select: { enrollmentId: true, payload: true },
          })
        : [];
    const byEnrollment = new Map(snapshots.map((s) => [s.enrollmentId, s.payload]));
    return live.roster.students.map((student) => {
      const payload = byEnrollment.get(student.enrollmentId);
      if (publication && payload) {
        return {
          card: payload as ReportCard, // Written from reportCardSchema at publish.
          published: { publicationId: publication.id, version: publication.version },
        };
      }
      // buildClassViewModels makes a card for every roster student.
      return { card: live.cards.get(student.enrollmentId)!, published: null };
    });
  }

  /** One student's card for a term, computed live. Unknown or not in that session → 404. */
  async buildViewModel(
    enrollmentId: string,
    termId: string,
    db: Db = this.prisma,
  ): Promise<ReportCard> {
    const [enrollment, term] = await Promise.all([
      db.enrollment.findUnique({
        where: { id: enrollmentId },
        select: { classId: true, sessionId: true },
      }),
      db.term.findUnique({ where: { id: termId }, select: { sessionId: true } }),
    ]);
    if (!enrollment || !term || enrollment.sessionId !== term.sessionId) throw notFound();
    const { cards } = await this.buildClassViewModels(enrollment.classId, termId, db);
    const card = cards.get(enrollmentId);
    if (!card) throw notFound();
    return card;
  }
}
