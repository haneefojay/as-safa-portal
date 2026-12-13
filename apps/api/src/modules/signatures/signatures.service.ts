import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { AuditAction, AuditEntity, ErrorCode, type SignatureStatus } from '@asafa/shared';
import { type AuthContext } from '../../common/http/auth-context';
import { FileStorage } from '../../infra/file-storage/file-storage.service';
import { AppException } from '../../infra/http/app.exception';
import { PrismaService, type Tx } from '../../infra/prisma/prisma.service';
import { actorOf } from '../academic/academic.util';
import { AuditService } from '../audit/audit.service';
import { notFound } from '../auth/policy.service';
import { detectImageType } from '../students/photo';
import {
  EmptySignatureError,
  HEAD_SIGNATURE_KEY,
  normaliseSignature,
  toDataUri,
  type UploadedSignature,
} from './signature';

type Db = PrismaService | Tx;

export { HEAD_SIGNATURE_KEY };

const FOLDER = 'private/signatures';

/**
 * Report card signatures (ADR-0021): each teacher's (drawn by the teacher, or uploaded or drawn
 * for them by an Admin) and the head of school's (Settings). Stored as private files; the report
 * card view model embeds them as data URIs, so a published card keeps the signature it had.
 */
@Injectable()
export class SignaturesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: FileStorage,
    private readonly audit: AuditService,
  ) {}

  // ---------------------------------------------------------------- teachers

  async setOwn(auth: AuthContext, file: UploadedSignature | undefined): Promise<SignatureStatus> {
    const teacher = await this.prisma.teacher.findUnique({
      where: { userId: auth.userId },
      select: { id: true },
    });
    if (!teacher) throw notFound();
    return this.setForTeacher(auth, teacher.id, file, 'self');
  }

  async setForTeacher(
    auth: AuthContext,
    teacherId: string,
    file: UploadedSignature | undefined,
    by: 'self' | 'admin' = 'admin',
  ): Promise<SignatureStatus> {
    const exists = await this.prisma.teacher.findUnique({
      where: { id: teacherId },
      select: { id: true },
    });
    if (!exists) throw notFound();
    const key = await this.store(file);
    const now = new Date();
    const previous = await this.prisma.$transaction(async (tx) => {
      const row = await tx.teacher.findUniqueOrThrow({
        where: { id: teacherId },
        select: { signatureKey: true },
      });
      await tx.teacher.update({
        where: { id: teacherId },
        data: { signatureKey: key, signatureUpdatedAt: now },
      });
      await this.audit.record(tx, {
        actor: actorOf(auth),
        action: AuditAction.SIGNATURE_CHANGED,
        entityType: AuditEntity.TEACHER,
        entityId: teacherId,
        meta: { signature: row.signatureKey ? 'replaced' : 'added', by },
      });
      return row.signatureKey;
    });
    if (previous) await this.storage.delete(previous);
    return { hasSignature: true, updatedAt: now.toISOString() };
  }

  async ownImage(auth: AuthContext): Promise<Buffer> {
    const teacher = await this.prisma.teacher.findUnique({
      where: { userId: auth.userId },
      select: { signatureKey: true },
    });
    return this.read(teacher?.signatureKey ?? null);
  }

  async teacherImage(teacherId: string): Promise<Buffer> {
    const teacher = await this.prisma.teacher.findUnique({
      where: { id: teacherId },
      select: { signatureKey: true },
    });
    return this.read(teacher?.signatureKey ?? null);
  }

  // ---------------------------------------------------------------- head of school

  async headStatus(db: Db = this.prisma): Promise<SignatureStatus> {
    const row = await db.schoolSetting.findUnique({ where: { key: HEAD_SIGNATURE_KEY } });
    const key = typeof row?.value === 'string' ? row.value : null;
    return { hasSignature: key !== null, updatedAt: key ? row!.updatedAt.toISOString() : null };
  }

  async headKey(db: Db = this.prisma): Promise<string | null> {
    const row = await db.schoolSetting.findUnique({ where: { key: HEAD_SIGNATURE_KEY } });
    return typeof row?.value === 'string' ? row.value : null;
  }

  async setHead(auth: AuthContext, file: UploadedSignature | undefined): Promise<SignatureStatus> {
    const key = await this.store(file);
    const previous = await this.prisma.$transaction(async (tx) => {
      const old = await this.headKey(tx);
      await tx.schoolSetting.upsert({
        where: { key: HEAD_SIGNATURE_KEY },
        create: { key: HEAD_SIGNATURE_KEY, value: key, updatedById: auth.userId },
        update: { value: key, updatedById: auth.userId },
      });
      await this.audit.record(tx, {
        actor: actorOf(auth),
        action: AuditAction.SIGNATURE_CHANGED,
        entityType: AuditEntity.SCHOOL_SETTING,
        entityId: HEAD_SIGNATURE_KEY,
        meta: { signature: old ? 'replaced' : 'added', by: 'admin' },
      });
      return old;
    });
    if (previous) await this.storage.delete(previous);
    return this.headStatus();
  }

  async headImage(): Promise<Buffer> {
    return this.read(await this.headKey());
  }

  // ---------------------------------------------------------------- report cards

  /** The stored signature as a data URI, or null (no key, or the file is missing). */
  async dataUri(key: string | null): Promise<string | null> {
    if (!key) return null;
    const data = await this.storage.get(key);
    return data ? toDataUri(data) : null;
  }

  // ---------------------------------------------------------------- helpers

  private async read(key: string | null): Promise<Buffer> {
    const data = key ? await this.storage.get(key) : null;
    if (!data) throw notFound();
    return data;
  }

  /** Validate, clean and store an upload; returns its storage key. */
  private async store(file: UploadedSignature | undefined): Promise<string> {
    if (!file || file.size === 0) {
      throw new AppException(400, ErrorCode.INVALID_FILE, 'Draw or upload a signature.');
    }
    const type = detectImageType(file.buffer);
    if (type !== 'png' && type !== 'jpeg' && type !== 'webp') {
      throw new AppException(
        400,
        ErrorCode.INVALID_FILE,
        'The signature must be a PNG, JPEG or WebP image.',
      );
    }
    let png: Buffer;
    try {
      png = await normaliseSignature(file.buffer);
    } catch (error) {
      throw new AppException(
        400,
        ErrorCode.INVALID_FILE,
        error instanceof EmptySignatureError
          ? 'The signature is empty. Draw it again, or use a clearer photo.'
          : 'This image could not be read. Try another file.',
      );
    }
    const key = `${FOLDER}/${randomUUID()}.png`;
    await this.storage.put(key, png);
    return key;
  }
}
