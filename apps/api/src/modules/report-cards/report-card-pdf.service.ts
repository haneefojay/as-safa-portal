import { createHash } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { type ReportCard } from '@asafa/shared';
import { safeFileName } from '../../common/http/file-response';
import { type AuthContext } from '../../common/http/auth-context';
import { FileStorage } from '../../infra/file-storage/file-storage.service';
import { SettingsService } from '../settings/settings.service';
import { renderReportCard } from './render/report-card.renderer';
import { ReportCardService, type SourcedReportCard } from './report-card.service';
import { StudentResultsService } from './student-results.service';

export interface PdfFile {
  fileName: string;
  body: Buffer;
}

/**
 * `tmp/pdf/<publicationId>-v<version>-<enrollmentId>-<photo>.pdf` (BE-5.1); expired by
 * maintenance. The photo is not part of the snapshot (ADR-0023), so the key names it: `none`,
 * or a short hash of the image. A changed or removed photo never serves a stale PDF.
 */
export function cachedCardKey(
  published: { publicationId: string; version: number },
  enrollmentId: string,
  photo: string | null,
): string {
  const tag = photo ? createHash('sha256').update(photo).digest('hex').slice(0, 16) : 'none';
  return `tmp/pdf/${published.publicationId}-v${published.version}-${enrollmentId}-${tag}.pdf`;
}

/** The school's logo bytes from settings storage, or null (placeholder crest, Q16). */
export async function schoolLogo(
  settings: SettingsService,
  storage: FileStorage,
): Promise<Buffer | null> {
  const key = await settings.logoKey();
  return key ? storage.get(key) : null;
}

/** `Bello_Aisha_First_Term_2026-2027.pdf` */
export function reportCardFileName(card: ReportCard): string {
  const firstName = card.student.otherNames.split(/\s+/)[0] ?? '';
  return safeFileName(
    [card.student.surname, firstName, card.term.name, card.term.sessionName],
    'pdf',
  );
}

/**
 * Report card PDFs (BE-5.1). Published cards come from the snapshot and are cached on disk per
 * publication version; anything else is computed live and carries the DRAFT watermark.
 * Callers check access first.
 */
@Injectable()
export class ReportCardPdfService {
  private readonly logger = new Logger(ReportCardPdfService.name);

  constructor(
    private readonly reportCards: ReportCardService,
    private readonly studentResults: StudentResultsService,
    private readonly settings: SettingsService,
    private readonly storage: FileStorage,
  ) {}

  /** Admins: any status. */
  async forAdmin(enrollmentId: string, termId: string): Promise<PdfFile> {
    return this.pdfFor(await this.reportCards.current(enrollmentId, termId));
  }

  /** Students: their own published card; anything else is 404 (StudentResultsService). */
  async forStudent(auth: AuthContext, termId: string): Promise<PdfFile> {
    return this.pdfFor(await this.studentResults.getPublished(auth, termId));
  }

  /** Parent results link (BE-6.2): the published card the link resolved to. */
  async forParent(sourced: SourcedReportCard): Promise<PdfFile> {
    return this.pdfFor(sourced);
  }

  /** The school's logo bytes, or null (placeholder crest). */
  logo(): Promise<Buffer | null> {
    return schoolLogo(this.settings, this.storage);
  }

  private async pdfFor({ card, published }: SourcedReportCard): Promise<PdfFile> {
    const fileName = reportCardFileName(card);
    if (!published) {
      return {
        fileName,
        body: await renderReportCard(card, { logo: await this.logo(), watermark: true }),
      };
    }
    const key = cachedCardKey(published, card.student.enrollmentId, card.photo);
    const cached = await this.storage.get(key);
    if (cached) return { fileName, body: cached };
    const body = await renderReportCard(card, { logo: await this.logo(), watermark: false });
    try {
      await this.storage.put(key, body);
    } catch (err) {
      // A full or read-only disk must not stop the download; the next request renders again.
      this.logger.warn({ err }, 'Could not cache report card PDF');
    }
    return { fileName, body };
  }
}
