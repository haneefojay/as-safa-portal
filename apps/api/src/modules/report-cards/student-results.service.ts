import { Injectable } from '@nestjs/common';
import { type MyResults, type ReportCard, upgradeReportCard } from '@asafa/shared';
import { type AuthContext } from '../../common/http/auth-context';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { notFound } from '../auth/policy.service';
import { loadCurrentSnapshot } from '../results/results-scope';
import { ReportCardService } from './report-card.service';

/**
 * A student's own published results (BE-4.6). The student always comes from the session, and
 * only snapshots of a PUBLISHED publication's current version are served (ADR-0010).
 * Graduated students keep access while their account is active (Q17).
 */
@Injectable()
export class StudentResultsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reportCards: ReportCardService,
  ) {}

  async list(auth: AuthContext): Promise<MyResults> {
    const rows = await this.prisma.reportCardSnapshot.findMany({
      where: {
        enrollment: { student: { userId: auth.userId } },
        publication: { status: 'PUBLISHED' },
      },
      select: {
        termId: true,
        version: true,
        publication: {
          select: { version: true, publishedAt: true, schoolClass: { select: { name: true } } },
        },
        term: {
          select: {
            name: true,
            number: true,
            session: { select: { name: true, startDate: true } },
          },
        },
      },
    });
    const items = rows
      .filter((r) => r.version === r.publication.version && r.publication.publishedAt)
      .sort(
        (a, b) =>
          b.term.session.startDate.getTime() - a.term.session.startDate.getTime() ||
          b.term.number - a.term.number,
      )
      .map((r) => ({
        termId: r.termId,
        termName: r.term.name,
        sessionName: r.term.session.name,
        className: r.publication.schoolClass.name,
        publishedAt: (r.publication.publishedAt ?? new Date(0)).toISOString(),
      }));
    return { items };
  }

  /** The published card for a term; unpublished, never published or not theirs → 404. */
  async get(auth: AuthContext, termId: string): Promise<ReportCard> {
    return (await this.getPublished(auth, termId)).card;
  }

  /** As `get`, with the publication version (the PDF cache key). */
  async getPublished(
    auth: AuthContext,
    termId: string,
  ): Promise<{ card: ReportCard; published: { publicationId: string; version: number } }> {
    const enrollment = await this.prisma.enrollment.findFirst({
      where: { student: { userId: auth.userId }, session: { terms: { some: { id: termId } } } },
      select: { id: true },
    });
    if (!enrollment) throw notFound();
    const snapshot = await loadCurrentSnapshot(this.prisma, {
      enrollmentId: enrollment.id,
      termId,
    });
    if (!snapshot) throw notFound();
    return {
      // Written from reportCardSchema at publish; the photo is added now (ADR-0023).
      card: await this.reportCards.withPhoto(upgradeReportCard(snapshot.payload)),
      published: { publicationId: snapshot.publicationId, version: snapshot.version },
    };
  }
}
