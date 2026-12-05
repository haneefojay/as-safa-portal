import { safeFileName } from '../../common/http/file-response';
import { type FileStorage } from '../../infra/file-storage/file-storage.service';
import { type SettingsService } from '../settings/settings.service';
import { renderReportCards } from './render/report-card.renderer';
import { schoolLogo } from './report-card-pdf.service';
import { type ReportCardService } from './report-card.service';

/** Queue `pdf` job names (ADR-0011). */
export const PDF_JOBS = { BULK_REPORT_CARDS: 'report-cards.bulk' } as const;

/** Job data. `requestedById` scopes the job to the Admin who started it (BE-5.2). */
export interface BulkReportCardsJobData {
  classId: string;
  termId: string;
  requestedById: string;
  /** Number of students when the job was queued; the first progress figure. */
  total: number;
  /** For the download's file name. */
  fileName: string;
}

export interface BulkReportCardsProgress {
  done: number;
  total: number;
}

/** Progress is reported every this many students (and at the end). */
export const PROGRESS_EVERY = 10;

/** `tmp/pdf/<jobId>.pdf`; deleted after 24 hours by maintenance (ADR-0018). */
export function bulkReportCardsKey(jobId: string): string {
  return `tmp/pdf/${jobId}.pdf`;
}

/** `JSS2_A_First_Term_2026-2027_report_cards.pdf` */
export function bulkReportCardsFileName(
  className: string,
  termName: string,
  sessionName: string,
): string {
  return safeFileName([className, termName, sessionName, 'report cards'], 'pdf');
}

/**
 * The `report-cards.bulk` work: build every card of the class (re-read now, so it reflects the
 * state at print time), render one document with a fresh page per student, store it.
 */
export async function printClassReportCards(
  deps: { reportCards: ReportCardService; settings: SettingsService; storage: FileStorage },
  jobId: string,
  data: Pick<BulkReportCardsJobData, 'classId' | 'termId' | 'fileName'>,
  onProgress: (progress: BulkReportCardsProgress) => Promise<void> | void,
): Promise<{ count: number; key: string }> {
  const sourced = await deps.reportCards.classCardsForPrint(data.classId, data.termId);
  const total = sourced.length;
  await onProgress({ done: 0, total });
  const pending: Promise<void>[] = [];
  const pdf = await renderReportCards(
    sourced.map(({ card, published }) => ({ card, watermark: published === null })),
    await schoolLogo(deps.settings, deps.storage),
    data.fileName.replace(/\.pdf$/, '').replace(/_/g, ' '),
    (done) => {
      if (done % PROGRESS_EVERY === 0 && done < total) {
        pending.push(Promise.resolve(onProgress({ done, total })));
      }
    },
  );
  await Promise.all(pending);
  const key = bulkReportCardsKey(jobId);
  await deps.storage.put(key, pdf);
  await onProgress({ done: total, total });
  return { count: total, key };
}
