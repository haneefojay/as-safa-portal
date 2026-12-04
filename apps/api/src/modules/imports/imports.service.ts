import { Injectable, Logger } from '@nestjs/common';
import ExcelJS from 'exceljs';
import {
  AuditAction,
  AuditEntity,
  ErrorCode,
  type ImportBatch,
  type ImportBatchDetail,
  type ImportBatchListQuery,
  type ImportCommitMode,
  type ImportCommitResult,
  type ImportRow,
  type ImportRowsQuery,
  type ImportStatus,
  type ImportSummary,
  type Paginated,
  toSkipTake,
} from '@asafa/shared';
import { type AuthContext } from '../../common/http/auth-context';
import { EnvService } from '../../config/env.service';
import { type Prisma } from '../../generated/prisma/client';
import { AppException } from '../../infra/http/app.exception';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { notFound } from '../auth/policy.service';
import { buildCredentialsZip, SCHOOL_NAME } from './credential-documents';
import { CredentialsVault } from './credentials-vault.service';
import { mappingFor } from './import-templates.service';
import { workbookToBuffer } from './import-workbook';
import { type StagedPayload } from './import.types';

const userRef = { select: { id: true, displayName: true, loginId: true } } as const;

/** Every column except the (large) staged rows. */
const batchSelect = {
  id: true,
  type: true,
  status: true,
  fileName: true,
  sheetName: true,
  summary: true,
  createdAt: true,
  expiresAt: true,
  commitMode: true,
  commitResult: true,
  committedAt: true,
  credentialsAvailableUntil: true,
  credentialsDownloadedAt: true,
  createdBy: userRef,
  committedBy: userRef,
  credentialsDownloadedBy: userRef,
} as const satisfies Prisma.ImportBatchSelect;

type BatchRow = Prisma.ImportBatchGetPayload<{ select: typeof batchSelect }>;
type UserRefRow = { id: string; displayName: string | null; loginId: string };

const toUserRef = (user: UserRefRow) => ({
  id: user.id,
  displayName: user.displayName ?? user.loginId,
});
const iso = (date: Date | null) => date?.toISOString() ?? null;

/** A staged batch past `expiresAt` is expired even before the hourly job marks it. */
export function effectiveStatus(
  batch: { status: ImportStatus; expiresAt: Date },
  now = new Date(),
): ImportStatus {
  return batch.status === 'STAGED' && batch.expiresAt <= now ? 'EXPIRED' : batch.status;
}

export function toImportBatch(row: BatchRow): ImportBatch {
  return {
    id: row.id,
    type: row.type,
    status: effectiveStatus(row),
    fileName: row.fileName,
    sheetName: row.sheetName,
    summary: row.summary as unknown as ImportSummary,
    createdAt: row.createdAt.toISOString(),
    createdBy: toUserRef(row.createdBy),
    expiresAt: row.expiresAt.toISOString(),
    committedAt: iso(row.committedAt),
    committedBy: row.committedBy ? toUserRef(row.committedBy) : null,
    commitMode: (row.commitMode as ImportCommitMode | null) ?? null,
    commitResult: (row.commitResult as ImportCommitResult | null) ?? null,
    credentialsAvailableUntil: iso(row.credentialsAvailableUntil),
    credentialsDownloadedAt: iso(row.credentialsDownloadedAt),
    credentialsDownloadedBy: row.credentialsDownloadedBy
      ? toUserRef(row.credentialsDownloadedBy)
      : null,
  };
}

export const importExpired = () =>
  new AppException(
    410,
    ErrorCode.IMPORT_EXPIRED,
    'This import has expired (staged files are kept for 24 hours). Upload the file again.',
  );

const DATE_TIME = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Lagos',
  hour: '2-digit',
  minute: '2-digit',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** BE-3.2 reads and BE-3.3 credential download. Staging and commit have their own services. */
@Injectable()
export class ImportsService {
  private readonly logger = new Logger(ImportsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly vault: CredentialsVault,
    private readonly env: EnvService,
  ) {}

  async getBatch(id: string): Promise<ImportBatch> {
    const row = await this.prisma.importBatch.findUnique({ where: { id }, select: batchSelect });
    if (!row) throw notFound();
    return toImportBatch(row);
  }

  async get(id: string, query: ImportRowsQuery): Promise<ImportBatchDetail> {
    const row = await this.prisma.importBatch.findUnique({
      where: { id },
      select: { ...batchSelect, rows: true },
    });
    if (!row) throw notFound();
    const batch = toImportBatch(row);
    const payload =
      batch.status === 'EXPIRED' ? null : (row.rows as unknown as StagedPayload | null);
    const q = query.q?.toLowerCase();
    const matching = (payload?.rows ?? []).filter(
      (r) =>
        (!query.status || r.status === query.status) &&
        (!q || Object.values(r.cells).some((value) => value.toLowerCase().includes(q))),
    );
    const { skip, take } = toSkipTake(query);
    const items: ImportRow[] = matching.slice(skip, skip + take).map((r) => ({
      rowNumber: r.rowNumber,
      status: r.status,
      errors: r.errors,
      warnings: r.warnings,
      cells: r.cells,
      outcome: r.outcome,
    }));
    return {
      ...batch,
      rows: { items, page: query.page, pageSize: query.pageSize, total: matching.length },
    };
  }

  async list(query: ImportBatchListQuery): Promise<Paginated<ImportBatch>> {
    const now = new Date();
    const where: Prisma.ImportBatchWhereInput = {
      ...(query.type ? { type: query.type } : {}),
      ...(query.status === 'EXPIRED'
        ? { OR: [{ status: 'EXPIRED' }, { status: 'STAGED', expiresAt: { lte: now } }] }
        : query.status === 'STAGED'
          ? { status: 'STAGED', expiresAt: { gt: now } }
          : query.status
            ? { status: query.status }
            : {}),
      ...(query.q ? { fileName: { contains: query.q, mode: 'insensitive' as const } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.importBatch.findMany({
        where,
        select: batchSelect,
        orderBy: { createdAt: 'desc' },
        ...toSkipTake(query),
      }),
      this.prisma.importBatch.count({ where }),
    ]);
    return { items: rows.map(toImportBatch), page: query.page, pageSize: query.pageSize, total };
  }

  /** Discards a staged (or expired) batch and its rows. A committed batch is history: 409. */
  async discard(id: string): Promise<void> {
    const row = await this.prisma.importBatch.findUnique({
      where: { id },
      select: { status: true },
    });
    if (!row) throw notFound();
    if (row.status === 'COMMITTED') {
      throw new AppException(
        409,
        ErrorCode.IMPORT_ALREADY_COMMITTED,
        'This import was already committed and cannot be discarded.',
      );
    }
    await this.prisma.importBatch.deleteMany({ where: { id, status: { not: 'COMMITTED' } } });
  }

  /**
   * The invalid rows as the Admin uploaded them, plus an "Errors" column, on a sheet with the
   * import's sheet name so the corrected file uploads straight back.
   */
  async errorsWorkbook(id: string): Promise<{ fileName: string; buffer: Buffer }> {
    const row = await this.prisma.importBatch.findUnique({
      where: { id },
      select: { type: true, status: true, expiresAt: true, fileName: true, rows: true },
    });
    if (!row) throw notFound();
    if (effectiveStatus(row) === 'EXPIRED' || row.rows === null) throw importExpired();
    const payload = row.rows as unknown as StagedPayload;

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet(mappingFor(row.type).sheetName, {
      views: [{ state: 'frozen', ySplit: 1 }],
    });
    sheet.columns = [
      ...payload.headers.map((header) => ({ header, width: 18, style: { numFmt: '@' } })),
      { header: 'Errors', width: 60 },
    ];
    sheet.getRow(1).font = { bold: true };
    for (const r of payload.rows.filter((r) => r.status === 'invalid')) {
      const errors = r.errors
        .map((e) => (e.column ? `${e.column}: ${e.message}` : e.message))
        .join('; ');
      sheet.addRow([...r.raw, `Row ${r.rowNumber}: ${errors}`]);
    }
    const base = row.fileName.replace(/\.xlsx$/i, '');
    return {
      fileName: `${base} - rows with errors.xlsx`,
      buffer: await workbookToBuffer(workbook),
    };
  }

  /**
   * One-time download (Q21): the encrypted credentials are read and deleted in one step. The
   * download is recorded before the zip is built; if building fails, both are undone.
   */
  async downloadCredentials(auth: AuthContext, id: string): Promise<Buffer> {
    const batch = await this.prisma.importBatch.findUnique({
      where: { id },
      select: {
        status: true,
        commitResult: true,
        credentialsDownloadedAt: true,
        credentialsAvailableUntil: true,
      },
    });
    if (!batch) throw notFound();
    if (batch.status !== 'COMMITTED') {
      throw new AppException(409, ErrorCode.CONFLICT, 'Commit the import first.');
    }
    if (batch.credentialsDownloadedAt) throw this.alreadyDownloaded(batch.credentialsDownloadedAt);

    const taken = await this.vault.take(id);
    if (!taken) {
      const latest = await this.prisma.importBatch.findUnique({
        where: { id },
        select: { credentialsDownloadedAt: true },
      });
      if (latest?.credentialsDownloadedAt)
        throw this.alreadyDownloaded(latest.credentialsDownloadedAt);
      const created = (batch.commitResult as ImportCommitResult | null)?.created ?? 0;
      if (created === 0 && !batch.credentialsAvailableUntil) {
        throw new AppException(
          409,
          ErrorCode.CONFLICT,
          'This import created no new logins, so there are no login details to download.',
        );
      }
      throw new AppException(
        410,
        ErrorCode.CREDENTIALS_EXPIRED,
        'The login details were kept for 1 hour after the import and have now been deleted. Reset passwords from each person’s page.',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.importBatch.update({
        where: { id },
        data: { credentialsDownloadedAt: new Date(), credentialsDownloadedById: auth.userId },
      });
      await this.audit.record(tx, {
        actor: { userId: auth.userId, role: auth.role },
        action: AuditAction.EXPORT_DOWNLOADED,
        entityType: AuditEntity.IMPORT_BATCH,
        entityId: id,
        meta: { export: 'import-credentials', count: taken.credentials.length },
      });
    });

    try {
      return await buildCredentialsZip(taken.credentials, {
        schoolName: SCHOOL_NAME,
        portalHost: new URL(this.env.get('APP_ORIGIN')).host,
      });
    } catch (error) {
      this.logger.error({ batchId: id }, 'Building the credentials zip failed; restoring');
      await taken.restore();
      await this.prisma.importBatch.update({
        where: { id },
        data: { credentialsDownloadedAt: null, credentialsDownloadedById: null },
      });
      throw error;
    }
  }

  private alreadyDownloaded(at: Date): AppException {
    return new AppException(
      410,
      ErrorCode.CREDENTIALS_ALREADY_DOWNLOADED,
      `The login details were already downloaded (${DATE_TIME.format(at)}). They can be downloaded only once. Reset a password from the person’s page if a slip is lost.`,
    );
  }
}
