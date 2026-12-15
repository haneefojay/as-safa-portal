import { Injectable, Logger } from '@nestjs/common';
import {
  AFFECTIVE_TRAITS,
  daysAbsent,
  type GradeBand,
  MAX_TOTAL,
  type PublicSchool,
  type PublishBlocker,
  type ReportCard,
  type ReportCardSignatures,
  type Settings,
  upgradeReportCard,
} from '@asafa/shared';
import { FileStorage } from '../../infra/file-storage/file-storage.service';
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
import { SignaturesService } from '../signatures/signatures.service';
import { cardPhoto } from '../students/photo';

type Db = PrismaService | Tx;

/** The TermComment columns a card reads (comments, attendance, affective domain). */
export interface StudentTermRecord {
  enrollmentId: string;
  classTeacherComment: string | null;
  principalComment: string | null;
  daysPresent: number | null;
  punctuality: number | null;
  neatness: number | null;
  honesty: number | null;
  cooperation: number | null;
  attentiveness: number | null;
  leadership: number | null;
}

/** Every trait and the days present are filled in. */
export function conductComplete(record: StudentTermRecord | undefined): boolean {
  if (!record || record.daysPresent === null) return false;
  return AFFECTIVE_TRAITS.every(({ key }) => record[key] !== null);
}

export interface ClassReportCards {
  term: TermScope;
  roster: ClassRoster;
  computed: ClassResults;
  /** Enrollment id → class teacher comment present. */
  commented: Set<string>;
  /** Enrollment id → every trait and the days present filled in. */
  conductDone: Set<string>;
  anyResultEntered: boolean;
  /** Class-level items that stop publishing, even when forced. */
  blockers: PublishBlocker[];
  /** `reportCard.showPhoto` (ADR-0023): the review lists students without a photo. */
  photosShown: boolean;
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
  comments: Map<string, StudentTermRecord>;
  signatures: ReportCardSignatures;
  generatedAt: Date;
}

/**
 * Class-level publish blockers (the school's template, 13 Dec 2026): attendance needs the days
 * school opened; every card is signed by the class teacher and the head of school.
 */
export function publishBlockers(ctx: {
  term: TermScope;
  className: string;
  signatures: ReportCardSignatures;
  records: Iterable<StudentTermRecord>;
}): PublishBlocker[] {
  const blockers: PublishBlocker[] = [];
  const { daysOpened } = ctx.term;
  if (daysOpened === null) {
    blockers.push({
      code: 'DAYS_OPENED_MISSING',
      message: `Set the days school opened for ${ctx.term.name} (Academics, Sessions and terms).`,
    });
  } else {
    const over = [...ctx.records].filter(
      (r) => r.daysPresent !== null && r.daysPresent > daysOpened,
    ).length;
    if (over > 0) {
      blockers.push({
        code: 'DAYS_PRESENT_EXCEED_OPENED',
        message: `${over === 1 ? '1 student has' : `${over} students have`} more days present than the ${daysOpened} days school opened.`,
      });
    }
  }
  const { classTeacher, head } = ctx.signatures;
  if (!classTeacher) {
    blockers.push({
      code: 'NO_CLASS_TEACHER',
      message: `Assign a class teacher to ${ctx.className}: they sign the report cards.`,
    });
  } else if (!classTeacher.image) {
    blockers.push({
      code: 'CLASS_TEACHER_SIGNATURE_MISSING',
      message: `${classTeacher.name}, the class teacher, has not added a signature.`,
    });
  }
  if (!head.image) {
    blockers.push({
      code: 'HEAD_SIGNATURE_MISSING',
      message: `Add the ${head.title}'s signature in Settings, Report card.`,
    });
  }
  return blockers;
}

/** Pure: one student's report card from the class computation (ADR-0010). */
export function toReportCard(ctx: CardContext, student: RosterStudent): ReportCard {
  const { settings } = ctx;
  const show = {
    position: settings['reportCard.showPosition'],
    classAverage: settings['reportCard.showClassAverage'],
    grade: settings['reportCard.showGrade'],
  };
  const result = ctx.computed.students.get(student.enrollmentId);
  const record = ctx.comments.get(student.enrollmentId);
  const present = record?.daysPresent ?? null;
  return {
    schemaVersion: 2,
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
      classAverage: show.classAverage
        ? (ctx.computed.subjectAverages.get(s.subjectId) ?? null)
        : null,
      position: show.position ? s.position : null,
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
    affective: AFFECTIVE_TRAITS.map(({ key, label }) => ({
      key,
      label,
      value: record?.[key] ?? null,
    })),
    attendance: {
      opened: ctx.term.daysOpened,
      present,
      absent: daysAbsent(ctx.term.daysOpened, present),
    },
    comments: {
      classTeacher: record?.classTeacherComment ?? null,
      head: record?.principalComment ?? null,
    },
    signatures: ctx.signatures,
    // Added when the card is shown (withPhoto), never computed here or stored (ADR-0023).
    photo: null,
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
  private readonly logger = new Logger(ReportCardService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly bands: GradeBandsService,
    private readonly settings: SettingsService,
    private readonly signatures: SignaturesService,
    private readonly storage: FileStorage,
  ) {}

  /**
   * The card with the student's current photo when the school shows photos, else with none
   * (ADR-0023). Every path that shows a card calls this: snapshots never hold a photo, so a
   * removed photo, or the setting turned off, is off every card at once, published or not.
   */
  async withPhoto(card: ReportCard): Promise<ReportCard> {
    if (!(await this.settings.get('reportCard.showPhoto'))) return { ...card, photo: null };
    const row = await this.prisma.enrollment.findUnique({
      where: { id: card.student.enrollmentId },
      select: { student: { select: { photoKey: true } } },
    });
    return { ...card, photo: await this.photoDataUri(row?.student.photoKey ?? null) };
  }

  /** The report card copy of a stored photo as a data URI; null if missing or unreadable. */
  private async photoDataUri(key: string | null): Promise<string | null> {
    if (!key) return null;
    try {
      const stored = await this.storage.get(key);
      if (!stored) return null;
      return `data:image/jpeg;base64,${(await cardPhoto(stored)).toString('base64')}`;
    } catch (err) {
      // A damaged photo must not stop a report card; it prints without one. No key in the log.
      this.logger.warn({ err }, 'Could not read a student photo for a report card');
      return null;
    }
  }

  /** Every student of a class for a term, computed live (ranking needs the whole class). */
  async buildClassViewModels(
    classId: string,
    termId: string,
    db: Db = this.prisma,
  ): Promise<ClassReportCards> {
    const term = await loadTerm(db, termId);
    const roster = await loadClassRoster(db, classId, term);
    const [results, bands, settings, school, commentRows, signatures] = await Promise.all([
      loadClassResults(db, roster, termId),
      this.bands.forLevel(roster.level, db),
      this.settings.getAll(db),
      this.settings.publicSchool(),
      db.termComment.findMany({
        where: { termId, enrollmentId: { in: roster.students.map((s) => s.enrollmentId) } },
      }),
      this.loadSignatures(db, roster, term),
    ]);
    const computed = computeClassResults(roster, results, bands);
    const comments = new Map<string, StudentTermRecord>(
      commentRows.map((c) => [c.enrollmentId, c]),
    );
    const ctx: CardContext = {
      term,
      roster,
      computed,
      bands,
      settings,
      school,
      comments,
      signatures,
      generatedAt: new Date(),
    };
    return {
      term,
      roster,
      computed,
      commented: new Set(
        commentRows.filter((c) => c.classTeacherComment).map((c) => c.enrollmentId),
      ),
      conductDone: new Set(commentRows.filter(conductComplete).map((c) => c.enrollmentId)),
      blockers: publishBlockers({
        term,
        className: roster.className,
        signatures,
        records: comments.values(),
      }),
      photosShown: settings['reportCard.showPhoto'],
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
   * The class teacher (the class's active class teacher for the session, else the last one) and
   * the head of school, with their signatures as data URIs (ADR-0021). Read once per class.
   */
  private async loadSignatures(
    db: Db,
    roster: ClassRoster,
    term: TermScope,
  ): Promise<ReportCardSignatures> {
    const [assignment, headTitle, headKey] = await Promise.all([
      db.classTeacherAssignment.findFirst({
        where: { classId: roster.classId, sessionId: term.sessionId },
        orderBy: [{ endedAt: { sort: 'desc', nulls: 'first' } }, { startedAt: 'desc' }],
        select: { teacher: { select: { firstName: true, lastName: true, signatureKey: true } } },
      }),
      this.settings.get('reportCard.headTitle', db),
      this.signatures.headKey(db),
    ]);
    const [classTeacherImage, headImage] = await Promise.all([
      this.signatures.dataUri(assignment?.teacher.signatureKey ?? null),
      this.signatures.dataUri(headKey),
    ]);
    return {
      classTeacher: assignment
        ? {
            name: `${assignment.teacher.firstName} ${assignment.teacher.lastName}`,
            image: classTeacherImage,
          }
        : null,
      head: { title: headTitle, image: headImage },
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
        // Written from reportCardSchema at publish.
        card: await this.withPhoto(upgradeReportCard(snapshot.payload)),
        published: { publicationId: snapshot.publicationId, version: snapshot.version },
      };
    }
    return {
      card: await this.withPhoto(await this.buildViewModel(enrollmentId, termId)),
      published: null,
    };
  }

  /**
   * Every card of a class for printing (BE-5.2), in roster order. While the class is published,
   * each student's published snapshot; a student without one (enrolled since) and every card of
   * an unpublished class is computed live, so it prints as a draft. Photos as in `withPhoto`.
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
    const showPhoto = await this.settings.get('reportCard.showPhoto', db);
    const sourced: SourcedReportCard[] = [];
    // One at a time, so a class of 40 never runs 40 image jobs at once; each takes a few ms.
    for (const student of live.roster.students) {
      const payload = byEnrollment.get(student.enrollmentId);
      const photo = showPhoto ? await this.photoDataUri(student.photoKey) : null;
      if (publication && payload) {
        sourced.push({
          // Written from reportCardSchema at publish.
          card: { ...upgradeReportCard(payload), photo },
          published: { publicationId: publication.id, version: publication.version },
        });
      } else {
        // buildClassViewModels makes a card for every roster student.
        sourced.push({
          card: { ...live.cards.get(student.enrollmentId)!, photo },
          published: null,
        });
      }
    }
    return sourced;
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
