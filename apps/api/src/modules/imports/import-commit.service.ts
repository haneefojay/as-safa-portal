import { Injectable } from '@nestjs/common';
import {
  AuditAction,
  AuditEntity,
  ErrorCode,
  IMPORT_COMMIT_CHUNK_SIZE,
  IMPORT_CREDENTIALS_TTL_SECONDS,
  type ImportCommitMode,
  type ImportCommitResult,
  type UpdateStudentRequest,
  type UpdateTeacherRequest,
} from '@asafa/shared';
import { type AuthContext } from '../../common/http/auth-context';
import { type Prisma } from '../../generated/prisma/client';
import { AppException } from '../../infra/http/app.exception';
import { IdempotencyService } from '../../infra/idempotency/idempotency.service';
import { PrismaService, type Tx } from '../../infra/prisma/prisma.service';
import { RedisService } from '../../infra/redis/redis.service';
import { AcademicService } from '../academic/academic.service';
import { type AuditActor, AuditService } from '../audit/audit.service';
import { notFound } from '../auth/policy.service';
import { EnrollmentService } from '../enrollments/enrollment.service';
import { StudentsService } from '../students/students.service';
import { TeachersService } from '../teachers/teachers.service';
import { UserAccountsService } from '../users/user-accounts.service';
import { CredentialsVault } from './credentials-vault.service';
import { effectiveStatus, importExpired } from './imports.service';
import {
  type IssuedCredential,
  type StagedPayload,
  type StagedRow,
  type StudentRowData,
  type TeacherRowData,
} from './import.types';

/** Passwords hashed at once (argon2 runs on the libuv pool, 4 threads by default). */
const HASH_CONCURRENCY = 4;
/** One chunk of 200 rows; generous for a slow VPS, still bounded. */
const CHUNK_TX_TIMEOUT_MS = 120_000;
const LOCK_SECONDS = 15 * 60;

const STUDENT_UPDATE_FIELDS = [
  'firstName',
  'middleName',
  'lastName',
  'dateOfBirth',
  'parentPhone',
  'homeAddress',
  'stateOfOrigin',
  'residency',
] as const;
const TEACHER_UPDATE_FIELDS = ['firstName', 'lastName'] as const;

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next;
      next += 1;
      results[i] = await fn(items[i] as T);
    }
  });
  await Promise.all(workers);
  return results;
}

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function pick<T extends object, K extends keyof T>(value: T, keys: readonly K[]): Partial<T> {
  const out: Partial<T> = {};
  for (const key of keys) if (value[key] !== undefined) out[key] = value[key];
  return out;
}

const studentName = (d: StudentRowData) =>
  [d.firstName, d.middleName, d.lastName].filter(Boolean).join(' ');

interface Pending {
  row: StagedRow;
  password?: { password: string; passwordHash: string };
}

/**
 * BE-3.3: writes the staged rows in chunks of 200, one transaction per chunk, reusing the same
 * create/update code as the single-record endpoints. Generated passwords go only to the
 * encrypted one-time credential store.
 */
@Injectable()
export class ImportCommitService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly idempotency: IdempotencyService,
    private readonly academic: AcademicService,
    private readonly students: StudentsService,
    private readonly teachers: TeachersService,
    private readonly enrollments: EnrollmentService,
    private readonly accounts: UserAccountsService,
    private readonly audit: AuditService,
    private readonly vault: CredentialsVault,
  ) {}

  commit(
    auth: AuthContext,
    batchId: string,
    mode: ImportCommitMode,
    idempotencyKey: string | undefined,
  ): Promise<ImportCommitResult> {
    return this.idempotency.run(
      {
        userId: auth.userId,
        route: `POST /imports/${batchId}/commit`,
        key: idempotencyKey,
        body: { mode },
      },
      () => this.commitLocked(auth, batchId, mode),
    );
  }

  /** A Redis lock stops two Admins (or two tabs with different keys) committing at once. */
  private async commitLocked(
    auth: AuthContext,
    batchId: string,
    mode: ImportCommitMode,
  ): Promise<ImportCommitResult> {
    const lockKey = `import-commit-lock:${batchId}`;
    const locked = await this.redis.client.set(lockKey, auth.userId, 'EX', LOCK_SECONDS, 'NX');
    if (locked !== 'OK') {
      throw new AppException(
        409,
        ErrorCode.IMPORT_IN_PROGRESS,
        'This import is being committed right now. Wait a moment, then refresh.',
      );
    }
    try {
      return await this.commitBatch(auth, batchId, mode);
    } finally {
      await this.redis.client.del(lockKey);
    }
  }

  private async commitBatch(
    auth: AuthContext,
    batchId: string,
    mode: ImportCommitMode,
  ): Promise<ImportCommitResult> {
    const actor: AuditActor = { userId: auth.userId, role: auth.role };
    const batch = await this.prisma.importBatch.findUnique({ where: { id: batchId } });
    if (!batch) throw notFound();
    if (batch.status === 'COMMITTED') {
      throw new AppException(
        409,
        ErrorCode.IMPORT_ALREADY_COMMITTED,
        'This import was already committed.',
      );
    }
    if (effectiveStatus(batch) === 'EXPIRED' || batch.rows === null) throw importExpired();

    const payload = batch.rows as unknown as StagedPayload;
    const pending = payload.rows.filter(
      (r) =>
        r.outcome === null &&
        r.data !== null &&
        (r.status === 'valid' || (r.status === 'update' && mode === 'create-and-update')),
    );
    const alreadyWritten = payload.rows.some(
      (r) => r.outcome === 'created' || r.outcome === 'updated',
    );
    if (pending.length === 0 && !alreadyWritten) {
      throw new AppException(
        409,
        ErrorCode.IMPORT_NOTHING_TO_COMMIT,
        mode === 'create-only' && payload.rows.some((r) => r.status === 'update')
          ? 'No new rows to import. Choose "create and update" to update the existing records.'
          : 'There are no valid rows to import. Fix the errors and upload the file again.',
      );
    }
    const sessionId =
      batch.type === 'STUDENTS'
        ? (await this.academic.requireCurrentSession(this.prisma)).id
        : null;

    const issued: IssuedCredential[] = [];
    const parts = chunks(pending, IMPORT_COMMIT_CHUNK_SIZE);
    // Hashing (CPU, libuv pool) of the next chunk overlaps the current chunk's transaction.
    let nextItems: Promise<Pending[]> | null = parts[0] ? this.withPasswords(parts[0]) : null;
    try {
      for (let i = 0; i < parts.length; i += 1) {
        const items = await nextItems!;
        nextItems = parts[i + 1] ? this.withPasswords(parts[i + 1]!) : null;
        nextItems?.catch(() => undefined); // surfaced when awaited; never unhandled
        issued.push(...(await this.commitChunk(actor, batchId, payload, items, sessionId)));
      }
    } catch (error) {
      // Rows of earlier chunks are committed: keep their logins downloadable. A retry
      // (same or new Idempotency-Key) continues with the rows not yet written.
      await this.vault.put(batchId, issued);
      if (issued.length > 0) {
        await this.prisma.importBatch.update({
          where: { id: batchId },
          data: { credentialsAvailableUntil: this.credentialsDeadline() },
        });
      }
      throw error;
    }

    for (const row of payload.rows) if (row.outcome === null) row.outcome = 'skipped';
    const created = payload.rows.filter((r) => r.outcome === 'created').length;
    const updated = payload.rows.filter((r) => r.outcome === 'updated').length;
    await this.vault.put(batchId, issued);
    const availableUntil =
      issued.length > 0 ? this.credentialsDeadline() : batch.credentialsAvailableUntil;
    const result: ImportCommitResult = {
      created,
      updated,
      skipped: payload.rows.length - created - updated,
      credentialsAvailableUntil: availableUntil?.toISOString() ?? null,
    };

    await this.prisma.$transaction(async (tx) => {
      await tx.importBatch.update({
        where: { id: batchId },
        data: {
          status: 'COMMITTED',
          rows: payload as unknown as Prisma.InputJsonValue,
          commitMode: mode,
          commitResult: result,
          committedAt: new Date(),
          committedById: auth.userId,
          credentialsAvailableUntil: availableUntil,
        },
      });
      await this.audit.record(tx, {
        actor,
        action: AuditAction.IMPORT_COMMITTED,
        entityType: AuditEntity.IMPORT_BATCH,
        entityId: batchId,
        meta: {
          type: batch.type,
          fileName: batch.fileName,
          mode,
          created: result.created,
          updated: result.updated,
          skipped: result.skipped,
        },
      });
    });
    return result;
  }

  private credentialsDeadline(): Date {
    return new Date(Date.now() + IMPORT_CREDENTIALS_TTL_SECONDS * 1000);
  }

  /** A generated password (and its argon2id hash) for each row that creates a login. */
  private withPasswords(chunk: StagedRow[]): Promise<Pending[]> {
    return mapLimit(chunk, HASH_CONCURRENCY, async (row) =>
      row.status === 'valid'
        ? { row, password: await this.accounts.newTemporaryPassword() }
        : { row },
    );
  }

  /**
   * One transaction. Passwords are hashed before it opens. Rows whose identifiers were taken
   * since staging are skipped with an error, not failed. The rows' outcomes are saved in the
   * same transaction, so a retry after a later failure does not write them twice.
   */
  private async commitChunk(
    actor: AuditActor,
    batchId: string,
    payload: StagedPayload,
    items: Pending[],
    sessionId: string | null,
  ): Promise<IssuedCredential[]> {
    const taken =
      sessionId === null
        ? await this.takenTeacherIdentifiers(items.map((i) => i.row))
        : await this.takenStudentIdentifiers(items.map((i) => i.row));
    // Classes and departments as they are now: one may have been deactivated or deleted
    // (ADR-0025) after the file was checked.
    const classes =
      sessionId === null
        ? null
        : new Map(
            (await this.prisma.schoolClass.findMany({ select: { id: true, isActive: true } })).map(
              (c) => [c.id, c.isActive],
            ),
          );
    const departments =
      sessionId === null
        ? null
        : new Set(
            (await this.prisma.department.findMany({ select: { id: true } })).map((d) => d.id),
          );

    const issued: IssuedCredential[] = [];
    const outcomes = new Map<StagedRow, Partial<StagedRow>>();
    await this.prisma.$transaction(
      async (tx) => {
        for (const { row, password } of items) {
          const problem = taken.get(row.rowNumber);
          if (problem) {
            outcomes.set(row, {
              outcome: 'skipped',
              status: 'invalid',
              errors: [...row.errors, problem],
            });
            continue;
          }
          if (sessionId !== null) {
            const data = row.data as StudentRowData;
            const classActive = classes?.get(data.classId);
            const gone =
              classActive === undefined
                ? {
                    column: 'Class',
                    message: `${data.className} was deleted after the file was checked.`,
                  }
                : password && !classActive
                  ? {
                      column: 'Class',
                      message: `${data.className} was deactivated after the file was checked.`,
                    }
                  : data.departmentId && !departments?.has(data.departmentId)
                    ? {
                        column: 'Department',
                        message: 'The department was deleted after the file was checked.',
                      }
                    : null;
            if (gone) {
              outcomes.set(row, {
                outcome: 'skipped',
                status: 'invalid',
                errors: [...row.errors, gone],
              });
              continue;
            }
            if (password) {
              await this.students.createInTx(tx, actor, data, password.passwordHash, sessionId);
              issued.push({
                name: studentName(data),
                className: data.className,
                loginId: data.admissionNumber,
                password: password.password,
              });
              outcomes.set(row, { outcome: 'created' });
            } else {
              const changed = await this.updateStudent(tx, actor, row, payload.fields, sessionId);
              outcomes.set(row, { outcome: changed ? 'updated' : 'unchanged' });
            }
          } else {
            const data = row.data as TeacherRowData;
            if (password) {
              await this.teachers.createInTx(tx, actor, data, password.passwordHash);
              issued.push({
                name: `${data.firstName} ${data.lastName}`,
                className: '',
                loginId: data.teacherNumber,
                password: password.password,
              });
              outcomes.set(row, { outcome: 'created' });
            } else {
              const input: UpdateTeacherRequest = pick(
                data,
                TEACHER_UPDATE_FIELDS.filter((f) => payload.fields.includes(f)),
              );
              const { changed } = await this.teachers.updateInTx(tx, actor, row.matchedId!, input);
              outcomes.set(row, { outcome: changed ? 'updated' : 'unchanged' });
            }
          }
        }
        // Saved with the chunk; applied to the in-memory rows only once the chunk commits.
        const next: StagedPayload = {
          ...payload,
          rows: payload.rows.map((r) => (outcomes.has(r) ? { ...r, ...outcomes.get(r) } : r)),
        };
        await tx.importBatch.update({
          where: { id: batchId },
          data: { rows: next as unknown as Prisma.InputJsonValue },
        });
      },
      { timeout: CHUNK_TX_TIMEOUT_MS, maxWait: 10_000 },
    );
    for (const [row, change] of outcomes) Object.assign(row, change);
    return issued;
  }

  /** Profile fields present in the file; an enrollment is added if the student has none this session. */
  private async updateStudent(
    tx: Tx,
    actor: AuditActor,
    row: StagedRow,
    fields: string[],
    sessionId: string,
  ): Promise<boolean> {
    const data = row.data as StudentRowData;
    const input: UpdateStudentRequest = pick(
      data,
      STUDENT_UPDATE_FIELDS.filter((f) => fields.includes(f)),
    );
    const { changed } =
      Object.keys(input).length > 0
        ? await this.students.updateInTx(tx, actor, row.matchedId!, input)
        : { changed: false };
    const enrollment = await tx.enrollment.findUnique({
      where: { studentId_sessionId: { studentId: row.matchedId!, sessionId } },
      select: { id: true },
    });
    if (enrollment) return changed;
    await this.enrollments.createInTx(tx, actor, {
      studentId: row.matchedId!,
      sessionId,
      classId: data.classId,
      departmentId: data.departmentId,
    });
    return true;
  }

  /** New-student rows whose Student ID or Admission Number was taken after staging. */
  private async takenStudentIdentifiers(rows: StagedRow[]) {
    const creates = rows.filter((r) => r.status === 'valid').map((r) => r.data as StudentRowData);
    const taken = new Map<number, { column: string; message: string }>();
    if (creates.length === 0) return taken;
    const [students, users] = await Promise.all([
      this.prisma.student.findMany({
        where: {
          OR: [
            { studentNumber: { in: creates.map((d) => d.studentNumber) } },
            { admissionNumber: { in: creates.map((d) => d.admissionNumber) } },
          ],
        },
        select: { studentNumber: true, admissionNumber: true },
      }),
      this.prisma.user.findMany({
        where: { loginId: { in: creates.map((d) => d.admissionNumber) } },
        select: { loginId: true },
      }),
    ]);
    const numbers = new Set(students.map((s) => s.studentNumber));
    const logins = new Set([
      ...students.map((s) => s.admissionNumber),
      ...users.map((u) => u.loginId),
    ]);
    for (const row of rows.filter((r) => r.status === 'valid')) {
      const data = row.data as StudentRowData;
      if (numbers.has(data.studentNumber)) {
        taken.set(row.rowNumber, {
          column: 'Student ID',
          message: 'Taken since the file was checked.',
        });
      } else if (logins.has(data.admissionNumber)) {
        taken.set(row.rowNumber, {
          column: 'Admission Number',
          message: 'Taken since the file was checked.',
        });
      }
    }
    return taken;
  }

  private async takenTeacherIdentifiers(rows: StagedRow[]) {
    const creates = rows.filter((r) => r.status === 'valid').map((r) => r.data as TeacherRowData);
    const taken = new Map<number, { column: string; message: string }>();
    if (creates.length === 0) return taken;
    const [users, teachers] = await Promise.all([
      this.prisma.user.findMany({
        where: { loginId: { in: creates.map((d) => d.teacherNumber) } },
        select: { loginId: true },
      }),
      this.prisma.teacher.findMany({
        where: { phone: { in: creates.map((d) => d.phone) } },
        select: { phone: true },
      }),
    ]);
    const logins = new Set(users.map((u) => u.loginId));
    const phones = new Set(teachers.map((t) => t.phone));
    for (const row of rows.filter((r) => r.status === 'valid')) {
      const data = row.data as TeacherRowData;
      if (logins.has(data.teacherNumber)) {
        taken.set(row.rowNumber, {
          column: 'Teacher ID',
          message: 'Taken since the file was checked.',
        });
      } else if (phones.has(data.phone)) {
        taken.set(row.rowNumber, { column: 'Phone', message: 'Taken since the file was checked.' });
      }
    }
    return taken;
  }
}
