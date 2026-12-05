import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { type Job } from 'bullmq';
import { AuditAction, AuditEntity, ErrorCode, type JobState, type JobStatus } from '@asafa/shared';
import { type AuthContext } from '../../common/http/auth-context';
import { FileStorage } from '../../infra/file-storage/file-storage.service';
import { AppException } from '../../infra/http/app.exception';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { JobQueue } from '../../infra/queue/job-queue.service';
import { AuditService } from '../audit/audit.service';
import { notFound } from '../auth/policy.service';
import {
  bulkReportCardsFileName,
  bulkReportCardsKey,
  type BulkReportCardsJobData,
  type BulkReportCardsProgress,
  PDF_JOBS,
} from '../report-cards/bulk-report-cards';
import { onTermRoster } from '../results/results-scope';

type BulkJob = Job<BulkReportCardsJobData, { count: number; key: string }>;

const QUEUED_STATES = ['waiting', 'active', 'delayed', 'prioritized'] as const;

function isProgress(value: unknown): value is BulkReportCardsProgress {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as BulkReportCardsProgress).done === 'number' &&
    typeof (value as BulkReportCardsProgress).total === 'number'
  );
}

/**
 * Background jobs the portal starts and polls (BE-5.2). Ownership lives in the job data: a job
 * is visible only to the Admin who started it; anyone else gets 404 (ADR-0004).
 */
@Injectable()
export class JobsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: JobQueue,
    private readonly storage: FileStorage,
    private readonly audit: AuditService,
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

    const queue = this.queue.queue('pdf');
    const running = (await queue.getJobs([...QUEUED_STATES])) as BulkJob[];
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

  async status(auth: AuthContext, jobId: string): Promise<JobStatus> {
    const job = await this.ownJob(auth, jobId);
    const raw = await job.getState();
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
    if (state === 'completed' && !(await this.storage.exists(bulkReportCardsKey(jobId)))) {
      state = 'expired';
    }
    const progress = isProgress(job.progress)
      ? { done: job.progress.done, total: job.progress.total }
      : { done: 0, total: job.data.total };
    return {
      jobId,
      state,
      progress,
      downloadUrl: state === 'completed' ? `/api/v1/jobs/${jobId}/download` : null,
    };
  }

  /** The finished PDF. Audited as an export (students' results leave the portal). */
  async download(auth: AuthContext, jobId: string): Promise<{ fileName: string; body: Buffer }> {
    const job = await this.ownJob(auth, jobId);
    if ((await job.getState()) !== 'completed') throw notFound();
    const body = await this.storage.get(bulkReportCardsKey(jobId));
    if (!body) throw notFound(); // Expired after 24 hours.
    await this.prisma.$transaction((tx) =>
      this.audit.record(tx, {
        actor: { userId: auth.userId, role: auth.role },
        action: AuditAction.EXPORT_DOWNLOADED,
        entityType: AuditEntity.SCHOOL_CLASS,
        entityId: job.data.classId,
        meta: { export: 'report-cards', termId: job.data.termId, count: job.data.total },
      }),
    );
    return { fileName: job.data.fileName, body };
  }

  private async ownJob(auth: AuthContext, jobId: string): Promise<BulkJob> {
    const job = (await this.queue.queue('pdf').getJob(jobId)) as BulkJob | undefined;
    if (!job || job.name !== PDF_JOBS.BULK_REPORT_CARDS || job.data.requestedById !== auth.userId) {
      throw notFound();
    }
    return job;
  }
}
