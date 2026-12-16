import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { type Job } from 'bullmq';
import { AuditAction, AuditEntity, ErrorCode, type JobState, type JobStatus } from '@asafa/shared';
import { type AuthContext } from '../../common/http/auth-context';
import { PDF_CONTENT_TYPE, ZIP_CONTENT_TYPE } from '../../common/http/file-response';
import { FileStorage } from '../../infra/file-storage/file-storage.service';
import { AppException } from '../../infra/http/app.exception';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { JobQueue } from '../../infra/queue/job-queue.service';
import { type QueueName } from '../../infra/queue/queue-names';
import { AuditService } from '../audit/audit.service';
import { notFound } from '../auth/policy.service';
import {
  EXPORT_JOBS,
  type FullExportJobData,
  fullExportFileName,
  fullExportKey,
} from '../exports/full-export';
import {
  bulkReportCardsFileName,
  bulkReportCardsKey,
  type BulkReportCardsJobData,
  PDF_JOBS,
} from '../report-cards/bulk-report-cards';
import { onTermRoster } from '../results/results-scope';
import { SettingsService } from '../settings/settings.service';

type BulkJob = Job<BulkReportCardsJobData>;
type ExportJob = Job<FullExportJobData>;

/** The jobs an Admin can poll: where they live, their file and how a download is audited. */
type OwnJob = { kind: 'report-cards'; job: BulkJob } | { kind: 'full-export'; job: ExportJob };

const QUEUED_STATES = ['waiting', 'active', 'delayed', 'prioritized'] as const;

/** Queue and job name of each kind; a job id is looked up in these queues only. */
const KINDS: readonly { kind: OwnJob['kind']; queue: QueueName; name: string }[] = [
  { kind: 'report-cards', queue: 'pdf', name: PDF_JOBS.BULK_REPORT_CARDS },
  { kind: 'full-export', queue: 'exports', name: EXPORT_JOBS.FULL },
];

function isProgress(value: unknown): value is { done: number; total: number } {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { done: unknown }).done === 'number' &&
    typeof (value as { total: unknown }).total === 'number'
  );
}

function fileKey(own: OwnJob): string {
  return own.kind === 'report-cards'
    ? bulkReportCardsKey(own.job.id ?? '')
    : fullExportKey(own.job.id ?? '');
}

/**
 * Background jobs the portal starts and polls: a class's report cards (BE-5.2) and the full
 * data export (BE-9.3). Ownership lives in the job data: a job is visible only to the Admin who
 * started it; anyone else gets 404 (ADR-0004).
 */
@Injectable()
export class JobsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: JobQueue,
    private readonly storage: FileStorage,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  /** Starts printing a class's report cards; the same Admin's running job is reused. */
  async startBulkReportCards(
    auth: AuthContext,
    classId: string,
    termId: string,
  ): Promise<{ jobId: string }> {
    const [schoolClass, term] = await Promise.all([
      this.prisma.schoolClass.findUnique({ where: { id: classId }, select: { name: true } }),
      this.prisma.term.findUnique({
        where: { id: termId },
        select: { name: true, sessionId: true, session: { select: { name: true } } },
      }),
    ]);
    if (!schoolClass || !term) throw notFound();

    const running = (await this.queue.queue('pdf').getJobs([...QUEUED_STATES])) as BulkJob[];
    const existing = running.find(
      (job) =>
        job.name === PDF_JOBS.BULK_REPORT_CARDS &&
        job.data.requestedById === auth.userId &&
        job.data.classId === classId &&
        job.data.termId === termId,
    );
    if (existing?.id) return { jobId: existing.id };

    // Same roster rule as the report cards (results-scope onTermRoster, Q30).
    const total = await this.prisma.enrollment.count({
      where: { classId, sessionId: term.sessionId, ...onTermRoster(termId) },
    });
    if (total === 0) {
      throw new AppException(409, ErrorCode.CONFLICT, 'This class has no students to print.');
    }
    const jobId = randomUUID();
    const data: BulkReportCardsJobData = {
      classId,
      termId,
      requestedById: auth.userId,
      total,
      fileName: bulkReportCardsFileName(schoolClass.name, term.name, term.session.name),
    };
    await this.queue.add('pdf', PDF_JOBS.BULK_REPORT_CARDS, data, { jobId });
    return { jobId };
  }

  /** Starts the full data export (BE-9.3); the same Admin's running export is reused. */
  async startFullExport(auth: AuthContext): Promise<{ jobId: string }> {
    const running = (await this.queue.queue('exports').getJobs([...QUEUED_STATES])) as ExportJob[];
    const existing = running.find(
      (job) => job.name === EXPORT_JOBS.FULL && job.data.requestedById === auth.userId,
    );
    if (existing?.id) return { jobId: existing.id };

    const school = await this.settings.getAll();
    const jobId = randomUUID();
    const data: FullExportJobData = {
      requestedById: auth.userId,
      fileName: fullExportFileName(school['school.name'], new Date()),
    };
    await this.queue.add('exports', EXPORT_JOBS.FULL, data, { jobId });
    return { jobId };
  }

  async status(auth: AuthContext, jobId: string): Promise<JobStatus> {
    let own = await this.ownJob(auth, jobId);
    const raw = await own.job.getState();
    // The job (and its progress) was read before its state: one that finished in between would
    // show as completed with the progress from before. Read it again to get the final figure.
    if (raw === 'completed') own = await this.ownJob(auth, jobId);
    let state: JobState;
    switch (raw) {
      case 'active':
      case 'completed':
      case 'failed':
        state = raw;
        break;
      case 'unknown':
        throw notFound();
      default:
        state = 'waiting';
    }
    if (state === 'completed' && !(await this.storage.exists(fileKey(own)))) {
      state = 'expired';
    }
    const progress = isProgress(own.job.progress)
      ? { done: own.job.progress.done, total: own.job.progress.total }
      : { done: 0, total: own.kind === 'report-cards' ? own.job.data.total : 0 };
    return {
      jobId,
      state,
      progress,
      downloadUrl: state === 'completed' ? `/api/v1/jobs/${jobId}/download` : null,
    };
  }

  /** The finished file. Audited as an export (students' data leaves the portal). */
  async download(
    auth: AuthContext,
    jobId: string,
  ): Promise<{ type: string; fileName: string; body: Buffer }> {
    const own = await this.ownJob(auth, jobId);
    if ((await own.job.getState()) !== 'completed') throw notFound();
    const body = await this.storage.get(fileKey(own));
    if (!body) throw notFound(); // Expired after 24 hours.
    await this.prisma.$transaction((tx) =>
      this.audit.record(
        tx,
        own.kind === 'report-cards'
          ? {
              actor: { userId: auth.userId, role: auth.role },
              action: AuditAction.EXPORT_DOWNLOADED,
              entityType: AuditEntity.SCHOOL_CLASS,
              entityId: own.job.data.classId,
              meta: {
                export: 'report-cards',
                termId: own.job.data.termId,
                count: own.job.data.total,
              },
            }
          : {
              actor: { userId: auth.userId, role: auth.role },
              action: AuditAction.EXPORT_DOWNLOADED,
              entityType: AuditEntity.DATA_EXPORT,
              entityId: jobId,
              meta: { export: 'full', bytes: body.length },
            },
      ),
    );
    return {
      type: own.kind === 'report-cards' ? PDF_CONTENT_TYPE : ZIP_CONTENT_TYPE,
      fileName: own.job.data.fileName,
      body,
    };
  }

  private async ownJob(auth: AuthContext, jobId: string): Promise<OwnJob> {
    for (const { kind, queue, name } of KINDS) {
      const job = (await this.queue.queue(queue).getJob(jobId)) as Job | undefined;
      if (!job) continue;
      const data = job.data as { requestedById?: string };
      if (job.name !== name || data.requestedById !== auth.userId) throw notFound();
      return kind === 'report-cards'
        ? { kind, job: job as BulkJob }
        : { kind, job: job as ExportJob };
    }
    throw notFound();
  }
}
