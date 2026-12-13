import { Injectable } from '@nestjs/common';
import {
  countSegments,
  normaliseNigerianPhone,
  PARENT_TOKEN_LENGTH,
  type PublishSmsPreview,
  type PublishSmsReason,
  type ReportCard,
  upgradeReportCard,
  type SegmentCount,
} from '@asafa/shared';
import { EnvService } from '../../config/env.service';
import { PrismaService, type Tx } from '../../infra/prisma/prisma.service';
import { ParentLinkService } from '../parent-links/parent-link.service';
import { resultsMessage } from '../parent-links/results-message';
import { ReportCardService } from '../report-cards/report-card.service';
import { SettingsService } from '../settings/settings.service';
import { SmsService } from '../sms/sms.service';
import { changedReportCards } from './report-card-diff';

type Db = PrismaService | Tx;

/** A placeholder token for previews, so the sample link has its real length. */
const SAMPLE_TOKEN = 'x'.repeat(PARENT_TOKEN_LENGTH);

/** `READY`: the first results text for this class and term; `UPDATED`: results changed. */
export type ResultsTemplateKind = 'READY' | 'UPDATED';

export interface PlannedText {
  enrollmentId: string;
  /** "Surname Firstname" */
  name: string;
  firstName: string;
  /** E.164 */
  phone: string;
  template: ResultsTemplateKind;
  /** Why an UPDATED text is sent (ADR-0020); null for READY. */
  reason: PublishSmsReason | null;
}

export interface PublishSmsPlan {
  texts: PlannedText[];
  /** Would be texted, but the parent phone is not a valid Nigerian mobile number. */
  skipped: { enrollmentId: string; name: string }[];
}

export interface PublishSmsCounts {
  /** UPDATED texts because the student's own results changed. */
  updated: number;
  /** UPDATED texts because only the position moved. */
  positionOnly: number;
  /** READY texts (never texted before for this class and term). */
  firstTime: number;
  skipped: number;
}

export function countsOf(plan: PublishSmsPlan): PublishSmsCounts {
  return {
    updated: plan.texts.filter((t) => t.reason === 'RESULTS').length,
    positionOnly: plan.texts.filter((t) => t.reason === 'POSITION').length,
    firstTime: plan.texts.filter((t) => t.template === 'READY').length,
    skipped: plan.skipped.length,
  };
}

/**
 * Who a publish texts and what (BE-6.3, ADR-0020). Students never texted for this publication
 * get the "ready" text; on a republish, students whose results changed against the previous
 * version get the "updated" text; nobody else is texted. The publish transaction and the
 * preview share `plan`, so the preview shows exactly what publishing would send.
 */
@Injectable()
export class PublishSmsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly env: EnvService,
    private readonly settings: SettingsService,
    private readonly reportCards: ReportCardService,
    private readonly links: ParentLinkService,
    private readonly sms: SmsService,
  ) {}

  /**
   * @param previousVersion The version the cards are compared with (0: nothing published yet).
   * @param cards The cards as they are (or will be) published, in roster order.
   */
  async plan(
    db: Db,
    publicationId: string | null,
    previousVersion: number,
    cards: ReadonlyMap<string, ReportCard>,
  ): Promise<PublishSmsPlan> {
    const enrollmentIds = [...cards.keys()];
    if (enrollmentIds.length === 0) return { texts: [], skipped: [] };
    const [previousRows, textedRows, students] = await Promise.all([
      publicationId && previousVersion > 0
        ? db.reportCardSnapshot.findMany({
            where: { publicationId, version: previousVersion },
            select: { enrollmentId: true, payload: true },
          })
        : [],
      publicationId
        ? db.smsLog.findMany({
            where: {
              kind: 'RESULTS_LINK',
              sourceId: publicationId,
              enrollmentId: { in: enrollmentIds },
            },
            select: { enrollmentId: true },
            distinct: ['enrollmentId'],
          })
        : [],
      db.enrollment.findMany({
        where: { id: { in: enrollmentIds } },
        select: {
          id: true,
          student: { select: { firstName: true, lastName: true, parentPhone: true, status: true } },
        },
      }),
    ]);
    const previous = new Map(
      // Written from reportCardSchema at publish.
      previousRows.map((r) => [r.enrollmentId, upgradeReportCard(r.payload)]),
    );
    const changed = changedReportCards(previous, cards);
    const texted = new Set(textedRows.map((r) => r.enrollmentId));
    const byId = new Map(students.map((s) => [s.id, s.student]));

    const plan: PublishSmsPlan = { texts: [], skipped: [] };
    for (const enrollmentId of enrollmentIds) {
      const student = byId.get(enrollmentId);
      // Q30: a withdrawn student stays in a published term's report cards, but their parent is
      // not texted when the term is republished.
      if (!student || student.status === 'WITHDRAWN') continue;
      const reason = changed.get(enrollmentId) ?? null;
      const template: ResultsTemplateKind | null = !texted.has(enrollmentId)
        ? 'READY'
        : reason
          ? 'UPDATED'
          : null;
      if (!template) continue;
      const name = `${student.lastName} ${student.firstName}`;
      const phone = normaliseNigerianPhone(student.parentPhone);
      if (!phone) {
        plan.skipped.push({ enrollmentId, name });
        continue;
      }
      plan.texts.push({
        enrollmentId,
        name,
        firstName: student.firstName,
        phone,
        template,
        reason: template === 'UPDATED' ? reason : null,
      });
    }
    return plan;
  }

  /**
   * Inside the publish transaction (the publication row already has its new version): rotate
   * the links of the students texted and write one PENDING text each. Returns the row ids to
   * enqueue after commit, and the counts for the audit row.
   */
  async writeInTx(
    tx: Tx,
    publication: { id: string; termId: string; version: number },
    termName: string,
    cards: ReadonlyMap<string, ReportCard>,
  ): Promise<{ ids: string[]; counts: PublishSmsCounts }> {
    const plan = await this.plan(tx, publication.id, publication.version - 1, cards);
    const tokens = await this.links.rotateMany(
      tx,
      publication.termId,
      plan.texts.map((t) => t.enrollmentId),
    );
    const templates = await this.templates(tx);
    const origin = this.env.get('APP_ORIGIN');
    const ids = await this.sms.createOutboxRows(
      tx,
      plan.texts.map((text) => ({
        kind: 'RESULTS_LINK' as const,
        sourceId: publication.id,
        enrollmentId: text.enrollmentId,
        dedupeKey: `results:${publication.id}:${publication.version}:${text.enrollmentId}`,
        phone: text.phone,
        message: resultsMessage(templates[text.template], {
          firstName: text.firstName,
          termName,
          token: tokens.get(text.enrollmentId)!, // rotateMany made one per text
          origin,
        }),
      })),
    );
    return { ids, counts: countsOf(plan) };
  }

  /** `GET …/publication/sms-preview`: what publishing now would send, and roughly the cost. */
  async preview(classId: string, termId: string): Promise<PublishSmsPreview> {
    const data = await this.reportCards.buildClassViewModels(classId, termId);
    const publication = await this.prisma.resultPublication.findUnique({
      where: { classId_termId: { classId, termId } },
      select: { id: true, version: true },
    });
    const plan = await this.plan(
      this.prisma,
      publication?.id ?? null,
      publication?.version ?? 0,
      data.cards,
    );
    const templates = await this.templates(this.prisma);
    const origin = this.env.get('APP_ORIGIN');
    const render = (template: ResultsTemplateKind, firstName: string) =>
      resultsMessage(templates[template], {
        firstName,
        termName: data.term.name,
        token: SAMPLE_TOKEN,
        origin,
      });

    let estimatedUnits = 0;
    let longest: { message: string; count: SegmentCount } | null = null;
    for (const text of plan.texts) {
      const message = render(text.template, text.firstName);
      const count = countSegments(message);
      estimatedUnits += count.segments;
      if (!longest || count.characters > longest.count.characters) longest = { message, count };
    }
    const updated = plan.texts.filter((t) => t.template === 'UPDATED');
    const sampleGroup = updated.length > 0 ? updated : plan.texts;
    const sampleTemplate: ResultsTemplateKind = updated.length > 0 ? 'UPDATED' : 'READY';
    const longestName = [...(sampleGroup.length ? sampleGroup : data.roster.students)]
      .map((s) => s.firstName)
      .reduce((a, b) => (b.length > a.length ? b : a), '');
    const sampleMessage = render(sampleTemplate, longestName);
    const shown = longest ?? { message: sampleMessage, count: countSegments(sampleMessage) };

    const warnings: string[] = [];
    const used = new Set(plan.texts.map((t) => t.template));
    for (const template of ['READY', 'UPDATED'] as const) {
      if (!used.has(template)) continue;
      const label = template === 'READY' ? 'results text' : '"results updated" text';
      const worst = plan.texts
        .filter((t) => t.template === template)
        .map((t) => countSegments(render(template, t.firstName)))
        .reduce((a, b) => (b.characters > a.characters ? b : a));
      if (worst.encoding === 'UCS2') {
        warnings.push(
          `The ${label} has characters that are not plain text (for example an emoji), so each text costs more. Edit it in Settings.`,
        );
      }
      if (worst.segments > 1) {
        warnings.push(
          `The ${label} is ${worst.characters} characters, so some parents' texts use ${worst.segments} SMS units. Shorten it in Settings to keep each text to one unit.`,
        );
      }
    }
    if (plan.skipped.length > 0) {
      warnings.push(
        `${plan.skipped.length} student(s) have no valid parent phone number and will not be texted.`,
      );
    }

    return {
      recipients: plan.texts.length,
      updated: updated.length,
      firstTime: plan.texts.length - updated.length,
      changedStudents: updated.map((t) => ({
        enrollmentId: t.enrollmentId,
        name: t.name,
        reason: t.reason ?? 'RESULTS',
      })),
      skipped: plan.skipped,
      encoding: shown.count.encoding,
      segments: shown.count.segments,
      estimatedUnits,
      sampleMessage,
      warnings,
    };
  }

  private async templates(db: Db): Promise<Record<ResultsTemplateKind, string>> {
    const settings = await this.settings.getAll(db);
    return {
      READY: settings['sms.resultsTemplate'],
      UPDATED: settings['sms.resultsUpdatedTemplate'],
    };
  }
}
