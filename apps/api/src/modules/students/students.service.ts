import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  ageOn,
  AuditAction,
  AuditEntity,
  type CreateStudentRequest,
  type Enrollment,
  ErrorCode,
  maskPhone,
  type OwnStudentProfile,
  type Paginated,
  Role,
  type Student,
  type StudentListItem,
  type StudentListQuery,
  type StudentWithPassword,
  todayInLagos,
  type UpdateStudentRequest,
} from '@asafa/shared';
import { type AuthContext } from '../../common/http/auth-context';
import { Prisma, type Student as StudentRow, type User } from '../../generated/prisma/client';
import { AppException } from '../../infra/http/app.exception';
import { PrismaService, type Tx } from '../../infra/prisma/prisma.service';
import { FileStorage } from '../../infra/file-storage/file-storage.service';
import { type AuditActor, AuditService } from '../audit/audit.service';
import { AcademicService } from '../academic/academic.service';
import { notFound, PolicyService } from '../auth/policy.service';
import { EnrollmentService, toEnrollment } from '../enrollments/enrollment.service';
import { duplicateField, UserAccountsService } from '../users/user-accounts.service';
import { detectImageType, normalisePhoto, type UploadedPhoto } from './photo';

export type StudentWithUser = StudentRow & { user: User };

const toDateString = (date: Date) => date.toISOString().slice(0, 10);
const actorOf = (auth: AuthContext): AuditActor => ({ userId: auth.userId, role: auth.role });
const ref = (id: string) => ({ entityType: AuditEntity.STUDENT, entityId: id });

function toStudent(row: StudentWithUser, enrollment: Enrollment | null = null): Student {
  const dateOfBirth = toDateString(row.dateOfBirth);
  return {
    id: row.id,
    studentNumber: row.studentNumber,
    admissionNumber: row.admissionNumber,
    firstName: row.firstName,
    middleName: row.middleName,
    lastName: row.lastName,
    dateOfBirth,
    age: ageOn(dateOfBirth, todayInLagos()),
    parentPhone: row.parentPhone,
    homeAddress: row.homeAddress,
    stateOfOrigin: row.stateOfOrigin,
    residency: row.residency,
    status: row.status,
    hasPhoto: row.photoKey !== null,
    currentEnrollment: enrollment,
    account: {
      status: row.user.status,
      mustChangePassword: row.user.mustChangePassword,
      lastLoginAt: row.user.lastLoginAt?.toISOString() ?? null,
    },
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toListItem(row: StudentRow & { className: string | null }): StudentListItem {
  return {
    id: row.id,
    studentNumber: row.studentNumber,
    admissionNumber: row.admissionNumber,
    firstName: row.firstName,
    middleName: row.middleName,
    lastName: row.lastName,
    parentPhoneMasked: maskPhone(row.parentPhone),
    status: row.status,
    className: row.className,
  };
}

/** For audit rows: phone numbers masked (ADR-0009). */
function auditView(row: Partial<StudentRow>): Record<string, string | null> {
  const view: Record<string, string | null> = {};
  for (const [key, value] of Object.entries(row)) {
    if (value === undefined) continue;
    if (key === 'parentPhone' && typeof value === 'string') view[key] = maskPhone(value);
    else if (value instanceof Date) view[key] = toDateString(value);
    else if (value === null || typeof value === 'string') view[key] = value;
    else view[key] = JSON.stringify(value);
  }
  return view;
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

const fullName = (first: string, last: string) => `${first} ${last}`;

/** Students (BE-1.4). Admin-only, except the student's own profile and photo. */
@Injectable()
export class StudentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: UserAccountsService,
    private readonly audit: AuditService,
    private readonly policy: PolicyService,
    private readonly storage: FileStorage,
    private readonly academic: AcademicService,
    private readonly enrollments: EnrollmentService,
  ) {}

  /**
   * `q` matches every word against the full name (any order, partial, case-insensitive, using
   * the trigram index), or the whole query as a prefix of the Student ID or Admission Number.
   */
  async list(query: StudentListQuery): Promise<Paginated<StudentListItem>> {
    const sessionId =
      query.sessionId ?? (await this.academic.currentSession(this.prisma))?.id ?? null;
    const conditions: Prisma.Sql[] = [];
    if (query.classId) conditions.push(Prisma.sql`e."classId" = ${query.classId}::uuid`);
    if (query.departmentId)
      conditions.push(Prisma.sql`e."departmentId" = ${query.departmentId}::uuid`);
    if (query.status) conditions.push(Prisma.sql`s."status" = ${query.status}::"StudentStatus"`);
    if (query.q) {
      const words = query.q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5);
      const nameMatch = Prisma.join(
        words.map(
          (word) =>
            Prisma.sql`lower(s."firstName" || ' ' || coalesce(s."middleName" || ' ', '') || s."lastName") LIKE ${`%${escapeLike(word)}%`}`,
        ),
        ' AND ',
      );
      const idPrefix = `${escapeLike(query.q.toUpperCase())}%`;
      conditions.push(
        Prisma.sql`((${nameMatch}) OR s."studentNumber" LIKE ${idPrefix} OR s."admissionNumber" LIKE ${idPrefix})`,
      );
    }
    const where =
      conditions.length > 0 ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}` : Prisma.empty;
    const offset = (query.page - 1) * query.pageSize;

    const rows = await this.prisma.$queryRaw<
      (StudentRow & { className: string | null; total: bigint })[]
    >`
      SELECT s.*, c."name" AS "className", count(*) OVER () AS total
      FROM "Student" s
      LEFT JOIN "Enrollment" e ON e."studentId" = s."id" AND e."sessionId" = ${sessionId}::uuid
      LEFT JOIN "SchoolClass" c ON c."id" = e."classId"
      ${where}
      ORDER BY s."lastName", s."firstName", s."admissionNumber"
      LIMIT ${query.pageSize} OFFSET ${offset}`;
    const total = rows[0]
      ? Number(rows[0].total)
      : await this.countIfPastEnd(where, offset, sessionId);
    return { items: rows.map(toListItem), page: query.page, pageSize: query.pageSize, total };
  }

  async get(id: string): Promise<Student> {
    return this.withEnrollment(await this.findOrThrow(this.prisma, id));
  }

  async getOwn(auth: AuthContext): Promise<OwnStudentProfile> {
    const row = await this.prisma.student.findUnique({
      where: { userId: auth.userId },
      include: { user: true },
    });
    if (!row) throw notFound();
    const { account: _account, ...own } = await this.withEnrollment(row);
    return own;
  }

  async create(auth: AuthContext, input: CreateStudentRequest): Promise<StudentWithPassword> {
    const { password, passwordHash } = await this.accounts.newTemporaryPassword();
    const row = await this.prisma.$transaction(async (tx) => {
      const session = await this.academic.requireCurrentSession(tx);
      return this.createInTx(tx, actorOf(auth), input, passwordHash, session.id);
    });
    return { student: await this.withEnrollment(row), temporaryPassword: password };
  }

  /**
   * User + Student + Enrollment in `sessionId`, audited, inside the caller's transaction.
   * Used by `POST /students` and the bulk import (BE-3.3). 409 if an identifier is taken.
   */
  async createInTx(
    tx: Tx,
    actor: AuditActor,
    input: CreateStudentRequest,
    passwordHash: string,
    sessionId: string,
  ): Promise<StudentWithUser> {
    await this.assertIdentifiersFree(tx, input);
    const user = await tx.user.create({
      data: {
        role: Role.STUDENT,
        loginId: input.admissionNumber,
        displayName: fullName(input.firstName, input.lastName),
        passwordHash,
        mustChangePassword: true,
      },
    });
    const student = await tx.student.create({
      data: {
        userId: user.id,
        studentNumber: input.studentNumber,
        admissionNumber: input.admissionNumber,
        firstName: input.firstName,
        middleName: input.middleName ?? null,
        lastName: input.lastName,
        dateOfBirth: new Date(`${input.dateOfBirth}T00:00:00Z`),
        parentPhone: input.parentPhone,
        homeAddress: input.homeAddress,
        stateOfOrigin: input.stateOfOrigin,
        residency: input.residency,
      },
      include: { user: true },
    });
    await this.audit.record(tx, {
      actor,
      action: AuditAction.USER_CREATED,
      ...ref(student.id),
      after: auditView({
        studentNumber: student.studentNumber,
        admissionNumber: student.admissionNumber,
        firstName: student.firstName,
        lastName: student.lastName,
      }),
      meta: { userId: user.id, role: Role.STUDENT },
    });
    await this.enrollments.createInTx(tx, actor, {
      studentId: student.id,
      sessionId,
      classId: input.classId,
      departmentId: input.departmentId,
    });
    return student;
  }

  /** Admission Number changes move the Login ID in the same transaction (ADR-0006). */
  async update(auth: AuthContext, id: string, input: UpdateStudentRequest): Promise<Student> {
    const { row } = await this.prisma.$transaction((tx) =>
      this.updateInTx(tx, actorOf(auth), id, input),
    );
    return this.withEnrollment(row);
  }

  /**
   * Profile update inside the caller's transaction, audited with the changed fields only.
   * `changed` is false when every given value was already current (nothing is written).
   */
  async updateInTx(
    tx: Tx,
    actor: AuditActor,
    id: string,
    input: UpdateStudentRequest,
  ): Promise<{ row: StudentWithUser; changed: boolean }> {
    const before = await this.findOrThrow(tx, id);
    const data: Prisma.StudentUpdateInput = {};
    const changedBefore: Partial<StudentRow> = {};
    const changedAfter: Partial<StudentRow> = {};

    for (const key of [
      'studentNumber',
      'admissionNumber',
      'firstName',
      'middleName',
      'lastName',
      'parentPhone',
      'homeAddress',
      'stateOfOrigin',
      'residency',
    ] as const) {
      const value = input[key];
      if (value === undefined || value === before[key]) continue;
      Object.assign(data, { [key]: value });
      Object.assign(changedBefore, { [key]: before[key] });
      Object.assign(changedAfter, { [key]: value });
    }
    if (input.dateOfBirth !== undefined && input.dateOfBirth !== toDateString(before.dateOfBirth)) {
      data.dateOfBirth = new Date(`${input.dateOfBirth}T00:00:00Z`);
      changedBefore.dateOfBirth = before.dateOfBirth;
      changedAfter.dateOfBirth = data.dateOfBirth;
    }
    if (Object.keys(data).length === 0) return { row: before, changed: false };

    await this.assertIdentifiersFree(tx, input, before);
    const firstName = input.firstName ?? before.firstName;
    const lastName = input.lastName ?? before.lastName;
    await tx.user.update({
      where: { id: before.userId },
      data: {
        ...(changedAfter.admissionNumber ? { loginId: changedAfter.admissionNumber } : {}),
        displayName: fullName(firstName, lastName),
      },
    });
    const updated = await tx.student.update({ where: { id }, data, include: { user: true } });

    if (changedAfter.admissionNumber) {
      await this.audit.record(tx, {
        actor,
        action: AuditAction.STUDENT_LOGIN_ID_CHANGED,
        ...ref(id),
        before: { admissionNumber: before.admissionNumber },
        after: { admissionNumber: changedAfter.admissionNumber },
      });
    }
    await this.audit.record(tx, {
      actor,
      action: AuditAction.STUDENT_UPDATED,
      ...ref(id),
      before: auditView(changedBefore),
      after: auditView(changedAfter),
    });
    return { row: updated, changed: true };
  }

  async resetPassword(auth: AuthContext, id: string): Promise<string> {
    const row = await this.findOrThrow(this.prisma, id);
    return this.accounts.resetPassword(actorOf(auth), row.userId, ref(id));
  }

  async clearLockout(auth: AuthContext, id: string): Promise<void> {
    const row = await this.findOrThrow(this.prisma, id);
    await this.accounts.clearLockout(actorOf(auth), row.user, ref(id));
  }

  /** Status WITHDRAWN and login revoked; every record is kept. */
  async deactivate(auth: AuthContext, id: string): Promise<Student> {
    const row = await this.setActive(auth, id, false);
    await this.accounts.endAllSessions(row.userId);
    return this.withEnrollment(row);
  }

  /** Back to ACTIVE with a new generated password in the same step (Haneef, 3 Dec 2026). */
  async reactivate(auth: AuthContext, id: string): Promise<StudentWithPassword> {
    const { password, passwordHash } = await this.accounts.newTemporaryPassword();
    const row = await this.setActive(auth, id, true, passwordHash);
    await this.accounts.endAllSessions(row.userId);
    return { student: await this.withEnrollment(row), temporaryPassword: password };
  }

  /**
   * Permanently delete a record added by mistake (ADR-0024, Super Admin only). Refused with 409
   * once the student has any history: scores, comments, report cards, parent links, SMS,
   * promotion decisions, or a sign-in. Those students are deactivated instead, so results and
   * the append-only audit log (ADR-0009) stay whole. Earlier audit rows about the student stay.
   */
  async delete(auth: AuthContext, id: string): Promise<void> {
    const deleted = await this.prisma.$transaction(async (tx) => {
      const before = await this.findOrThrow(tx, id);
      const enrollments = await tx.enrollment.findMany({
        where: { studentId: id },
        include: {
          schoolClass: { select: { name: true } },
          _count: {
            select: {
              results: true,
              comments: true,
              snapshots: true,
              parentLinks: true,
              smsLogs: true,
            },
          },
          promotion: { select: { id: true } },
        },
      });
      const hasRecords = enrollments.some(
        (e) => Object.values(e._count).some((count) => count > 0) || e.promotion !== null,
      );
      const signedIn =
        before.user.lastLoginAt !== null ||
        before.user.passwordChangedAt !== null ||
        (await tx.auditLog.count({ where: { actorUserId: before.userId } })) > 0;
      if (hasRecords || signedIn) {
        throw new AppException(
          409,
          ErrorCode.CONFLICT,
          signedIn
            ? 'This student has already signed in, so the record cannot be deleted. Deactivate them instead.'
            : 'This student has scores or other records, so the record cannot be deleted. Deactivate them instead.',
        );
      }
      const enrollmentIds = enrollments.map((e) => e.id);
      await tx.studentSubject.deleteMany({ where: { enrollmentId: { in: enrollmentIds } } });
      await tx.enrollment.deleteMany({ where: { id: { in: enrollmentIds } } });
      await tx.student.delete({ where: { id } });
      await tx.user.delete({ where: { id: before.userId } });
      await this.audit.record(tx, {
        actor: actorOf(auth),
        action: AuditAction.STUDENT_DELETED,
        ...ref(id),
        before: {
          studentNumber: before.studentNumber,
          admissionNumber: before.admissionNumber,
          firstName: before.firstName,
          middleName: before.middleName,
          lastName: before.lastName,
          classes: enrollments.map((e) => e.schoolClass.name),
        },
      });
      return before;
    });
    await this.accounts.endAllSessions(deleted.userId);
    if (deleted.photoKey) await this.storage.delete(deleted.photoKey);
  }

  async setPhoto(auth: AuthContext, id: string, file: UploadedPhoto | undefined): Promise<Student> {
    if (!file || file.size === 0) {
      throw new AppException(400, ErrorCode.INVALID_FILE, 'Choose a photo to upload.');
    }
    if (!detectImageType(file.buffer)) {
      throw new AppException(
        400,
        ErrorCode.INVALID_FILE,
        'The photo must be a JPEG, PNG or WebP image.',
      );
    }
    let webp: Buffer;
    try {
      webp = await normalisePhoto(file.buffer);
    } catch {
      throw new AppException(
        400,
        ErrorCode.INVALID_FILE,
        'This image could not be read. Try another photo.',
      );
    }
    const before = await this.findOrThrow(this.prisma, id);
    const key = `private/photos/${randomUUID()}.webp`;
    await this.storage.put(key, webp);
    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.student.update({
        where: { id },
        data: { photoKey: key },
        include: { user: true },
      });
      await this.audit.record(tx, {
        actor: actorOf(auth),
        action: AuditAction.STUDENT_UPDATED,
        ...ref(id),
        meta: { photo: before.photoKey ? 'replaced' : 'added' },
      });
      return updated;
    });
    if (before.photoKey) await this.storage.delete(before.photoKey);
    return this.withEnrollment(row);
  }

  async deletePhoto(auth: AuthContext, id: string): Promise<void> {
    const before = await this.findOrThrow(this.prisma, id);
    if (!before.photoKey) return;
    await this.prisma.$transaction(async (tx) => {
      await tx.student.update({ where: { id }, data: { photoKey: null } });
      await this.audit.record(tx, {
        actor: actorOf(auth),
        action: AuditAction.STUDENT_UPDATED,
        ...ref(id),
        meta: { photo: 'removed' },
      });
    });
    await this.storage.delete(before.photoKey);
  }

  /** Admins, or the student themself; everyone else gets 404 (ADR-0007). */
  async getPhoto(auth: AuthContext, id: string): Promise<Buffer> {
    await this.policy.assertCanViewStudent(auth, id);
    const row = await this.prisma.student.findUnique({ where: { id }, select: { photoKey: true } });
    if (!row?.photoKey) throw notFound();
    const data = await this.storage.get(row.photoKey);
    if (!data) throw notFound();
    return data;
  }

  /** Deactivate, or reactivate with `passwordHash` set (a new generated password). */
  private async setActive(
    auth: AuthContext,
    id: string,
    active: boolean,
    passwordHash?: string,
  ): Promise<StudentWithUser> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.findOrThrow(tx, id);
      const status = active ? 'ACTIVE' : 'WITHDRAWN';
      const userStatus = active ? 'ACTIVE' : 'REVOKED';
      if (before.status === status && before.user.status === userStatus) {
        if (active) {
          throw new AppException(409, ErrorCode.CONFLICT, 'This student is already active.');
        }
        return before;
      }
      await tx.user.update({ where: { id: before.userId }, data: { status: userStatus } });
      const updated = await tx.student.update({
        where: { id },
        data: { status },
        include: { user: true },
      });
      await this.audit.record(tx, {
        actor: actorOf(auth),
        action: active ? AuditAction.USER_RESTORED : AuditAction.USER_REVOKED,
        ...ref(id),
        before: { status: before.status, accountStatus: before.user.status },
        after: { status, accountStatus: userStatus },
      });
      if (active) {
        if (!passwordHash) throw new Error('Reactivation needs a new password');
        await this.accounts.resetPasswordInTx(
          tx,
          actorOf(auth),
          before.userId,
          passwordHash,
          ref(id),
        );
        return tx.student.findUniqueOrThrow({ where: { id }, include: { user: true } });
      }
      return updated;
    });
  }

  private async assertIdentifiersFree(
    tx: Tx,
    input: { studentNumber?: string; admissionNumber?: string },
    current?: StudentRow,
  ): Promise<void> {
    if (input.studentNumber !== undefined && input.studentNumber !== current?.studentNumber) {
      const clash = await tx.student.findUnique({
        where: { studentNumber: input.studentNumber },
        select: { id: true },
      });
      if (clash)
        throw duplicateField('studentNumber', 'Another student already has this Student ID.');
    }
    if (input.admissionNumber !== undefined && input.admissionNumber !== current?.admissionNumber) {
      const clash = await tx.student.findUnique({
        where: { admissionNumber: input.admissionNumber },
        select: { id: true },
      });
      if (clash)
        throw duplicateField(
          'admissionNumber',
          'Another student already has this Admission Number.',
        );
      await this.accounts.assertLoginIdFree(
        tx,
        input.admissionNumber,
        'admissionNumber',
        current?.userId,
      );
    }
  }

  /** Adds the enrollment in the current session. */
  private async withEnrollment(row: StudentWithUser): Promise<Student> {
    const enrollment = await this.prisma.enrollment.findFirst({
      where: { studentId: row.id, session: { status: 'CURRENT' } },
      include: { session: true, schoolClass: true, department: true },
    });
    return toStudent(row, enrollment ? toEnrollment(enrollment) : null);
  }

  private async findOrThrow(tx: Tx | PrismaService, id: string): Promise<StudentWithUser> {
    const row = await tx.student.findUnique({ where: { id }, include: { user: true } });
    if (!row) throw notFound();
    return row;
  }

  private async countIfPastEnd(
    where: Prisma.Sql,
    offset: number,
    sessionId: string | null,
  ): Promise<number> {
    if (offset === 0) return 0;
    const [row] = await this.prisma.$queryRaw<{ total: bigint }[]>`
      SELECT count(*) AS total
      FROM "Student" s
      LEFT JOIN "Enrollment" e ON e."studentId" = s."id" AND e."sessionId" = ${sessionId}::uuid
      ${where}`;
    return Number(row?.total ?? 0);
  }
}
