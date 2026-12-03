import { Injectable } from '@nestjs/common';
import {
  AuditAction,
  AuditEntity,
  type CreateTeacherRequest,
  ErrorCode,
  maskPhone,
  normaliseNigerianPhone,
  type OwnTeacherProfile,
  type Paginated,
  Role,
  type Teacher,
  type TeacherListItem,
  type TeacherListQuery,
  type TeacherWithPassword,
  type UpdateTeacherRequest,
} from '@asafa/shared';
import { type AuthContext } from '../../common/http/auth-context';
import { Prisma, type Teacher as TeacherRow, type User } from '../../generated/prisma/client';
import { AppException } from '../../infra/http/app.exception';
import { PrismaService, type Tx } from '../../infra/prisma/prisma.service';
import { type AuditActor, AuditService } from '../audit/audit.service';
import { notFound } from '../auth/policy.service';
import { duplicateField, UserAccountsService } from '../users/user-accounts.service';

type TeacherWithUser = TeacherRow & { user: User };

const actorOf = (auth: AuthContext): AuditActor => ({ userId: auth.userId, role: auth.role });
const ref = (id: string) => ({ entityType: AuditEntity.TEACHER, entityId: id });

function toTeacher(row: TeacherWithUser): Teacher {
  return {
    id: row.id,
    teacherNumber: row.user.loginId,
    firstName: row.firstName,
    lastName: row.lastName,
    phone: row.phone,
    status: row.status,
    assignments: [],
    classTeacherOf: null,
    account: {
      status: row.user.status,
      mustChangePassword: row.user.mustChangePassword,
      lastLoginAt: row.user.lastLoginAt?.toISOString() ?? null,
    },
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toListItem(row: TeacherWithUser): TeacherListItem {
  return {
    id: row.id,
    teacherNumber: row.user.loginId,
    firstName: row.firstName,
    lastName: row.lastName,
    phoneMasked: maskPhone(row.phone),
    status: row.status,
  };
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/** Teachers (BE-1.5). They log in with a Teacher ID set here (ADR-0006, Q1). */
@Injectable()
export class TeachersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: UserAccountsService,
    private readonly audit: AuditService,
  ) {}

  /** `q`: name words (trigram index), Teacher ID prefix, or a phone number in any format. */
  async list(query: TeacherListQuery): Promise<Paginated<TeacherListItem>> {
    const conditions: Prisma.Sql[] = [];
    if (query.status) conditions.push(Prisma.sql`t."status" = ${query.status}::"TeacherStatus"`);
    if (query.q) {
      const words = query.q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5);
      const nameMatch = Prisma.join(
        words.map(
          (word) =>
            Prisma.sql`lower(t."firstName" || ' ' || t."lastName") LIKE ${`%${escapeLike(word)}%`}`,
        ),
        ' AND ',
      );
      const alternatives = [
        Prisma.sql`(${nameMatch})`,
        Prisma.sql`u."loginId" LIKE ${`${escapeLike(query.q.toUpperCase())}%`}`,
      ];
      const phone = normaliseNigerianPhone(query.q);
      if (phone) alternatives.push(Prisma.sql`t."phone" = ${phone}`);
      conditions.push(Prisma.sql`(${Prisma.join(alternatives, ' OR ')})`);
    }
    const where =
      conditions.length > 0 ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}` : Prisma.empty;

    const [ids, [count]] = await Promise.all([
      this.prisma.$queryRaw<{ id: string }[]>`
        SELECT t.id FROM "Teacher" t JOIN "User" u ON u.id = t."userId"
        ${where}
        ORDER BY t."lastName", t."firstName", u."loginId"
        LIMIT ${query.pageSize} OFFSET ${(query.page - 1) * query.pageSize}`,
      this.prisma.$queryRaw<{ total: bigint }[]>`
        SELECT count(*) AS total FROM "Teacher" t JOIN "User" u ON u.id = t."userId" ${where}`,
    ]);
    const rows = await this.prisma.teacher.findMany({
      where: { id: { in: ids.map((row) => row.id) } },
      include: { user: true },
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return {
      items: ids.flatMap(({ id }) => {
        const row = byId.get(id);
        return row ? [toListItem(row)] : [];
      }),
      page: query.page,
      pageSize: query.pageSize,
      total: Number(count?.total ?? 0),
    };
  }

  async get(id: string): Promise<Teacher> {
    return toTeacher(await this.findOrThrow(this.prisma, id));
  }

  async getOwn(auth: AuthContext): Promise<OwnTeacherProfile> {
    const row = await this.prisma.teacher.findUnique({
      where: { userId: auth.userId },
      include: { user: true },
    });
    if (!row) throw notFound();
    const { account: _account, ...own } = toTeacher(row);
    return own;
  }

  async create(auth: AuthContext, input: CreateTeacherRequest): Promise<TeacherWithPassword> {
    const { password, passwordHash } = await this.accounts.newTemporaryPassword();
    const row = await this.prisma.$transaction(async (tx) => {
      await this.assertIdentifiersFree(tx, input);
      const user = await tx.user.create({
        data: {
          role: Role.TEACHER,
          loginId: input.teacherNumber,
          displayName: `${input.firstName} ${input.lastName}`,
          passwordHash,
          mustChangePassword: true,
        },
      });
      const teacher = await tx.teacher.create({
        data: {
          userId: user.id,
          firstName: input.firstName,
          lastName: input.lastName,
          phone: input.phone,
        },
        include: { user: true },
      });
      await this.audit.record(tx, {
        actor: actorOf(auth),
        action: AuditAction.USER_CREATED,
        ...ref(teacher.id),
        after: {
          teacherNumber: input.teacherNumber,
          firstName: input.firstName,
          lastName: input.lastName,
          phone: maskPhone(input.phone),
        },
        meta: { userId: user.id, role: Role.TEACHER },
      });
      return teacher;
    });
    return { teacher: toTeacher(row), temporaryPassword: password };
  }

  /** A Teacher ID change moves the Login ID; a phone change does not (ADR-0006). */
  async update(auth: AuthContext, id: string, input: UpdateTeacherRequest): Promise<Teacher> {
    const row = await this.prisma.$transaction(async (tx) => {
      const before = await this.findOrThrow(tx, id);
      const current = {
        teacherNumber: before.user.loginId,
        firstName: before.firstName,
        lastName: before.lastName,
        phone: before.phone,
      };
      const changedBefore: Record<string, string> = {};
      const changedAfter: Record<string, string> = {};
      for (const key of ['teacherNumber', 'firstName', 'lastName', 'phone'] as const) {
        const value = input[key];
        if (value === undefined || value === current[key]) continue;
        changedBefore[key] = key === 'phone' ? maskPhone(current[key]) : current[key];
        changedAfter[key] = key === 'phone' ? maskPhone(value) : value;
      }
      if (Object.keys(changedAfter).length === 0) return before;

      await this.assertIdentifiersFree(tx, input, before);
      const firstName = input.firstName ?? before.firstName;
      const lastName = input.lastName ?? before.lastName;
      await tx.user.update({
        where: { id: before.userId },
        data: {
          ...(changedAfter.teacherNumber ? { loginId: input.teacherNumber } : {}),
          displayName: `${firstName} ${lastName}`,
        },
      });
      const updated = await tx.teacher.update({
        where: { id },
        data: { firstName, lastName, phone: input.phone ?? before.phone },
        include: { user: true },
      });
      await this.audit.record(tx, {
        actor: actorOf(auth),
        action: AuditAction.TEACHER_UPDATED,
        ...ref(id),
        before: changedBefore,
        after: changedAfter,
        ...(changedAfter.teacherNumber ? { meta: { loginIdChanged: true } } : {}),
      });
      return updated;
    });
    return toTeacher(row);
  }

  async resetPassword(auth: AuthContext, id: string): Promise<string> {
    const row = await this.findOrThrow(this.prisma, id);
    return this.accounts.resetPassword(actorOf(auth), row.userId, ref(id));
  }

  async clearLockout(auth: AuthContext, id: string): Promise<void> {
    const row = await this.findOrThrow(this.prisma, id);
    await this.accounts.clearLockout(actorOf(auth), row.user, ref(id));
  }

  /**
   * The teacher has left: status LEFT, login revoked, sessions ended now. Everything they
   * entered stays. TODO(BE-2.3): end their active assignments in the same transaction.
   */
  async revoke(auth: AuthContext, id: string): Promise<Teacher> {
    const row = await this.setActive(auth, id, false);
    await this.accounts.endAllSessions(row.userId);
    return toTeacher(row);
  }

  /** Back to ACTIVE with a new generated password in the same step (Haneef, 3 Dec 2026). */
  async restore(auth: AuthContext, id: string): Promise<TeacherWithPassword> {
    const { password, passwordHash } = await this.accounts.newTemporaryPassword();
    const row = await this.setActive(auth, id, true, passwordHash);
    await this.accounts.endAllSessions(row.userId);
    return { teacher: toTeacher(row), temporaryPassword: password };
  }

  /** Deactivate, or reactivate with `passwordHash` set (a new generated password). */
  private async setActive(
    auth: AuthContext,
    id: string,
    active: boolean,
    passwordHash?: string,
  ): Promise<TeacherWithUser> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.findOrThrow(tx, id);
      const status = active ? 'ACTIVE' : 'LEFT';
      const userStatus = active ? 'ACTIVE' : 'REVOKED';
      if (before.status === status && before.user.status === userStatus) {
        if (active) {
          throw new AppException(409, ErrorCode.CONFLICT, 'This teacher is already active.');
        }
        return before;
      }
      await tx.user.update({ where: { id: before.userId }, data: { status: userStatus } });
      const updated = await tx.teacher.update({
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
        return tx.teacher.findUniqueOrThrow({ where: { id }, include: { user: true } });
      }
      return updated;
    });
  }

  private async assertIdentifiersFree(
    tx: Tx,
    input: { teacherNumber?: string; phone?: string },
    current?: TeacherWithUser,
  ): Promise<void> {
    if (input.teacherNumber !== undefined && input.teacherNumber !== current?.user.loginId) {
      await this.accounts.assertLoginIdFree(
        tx,
        input.teacherNumber,
        'teacherNumber',
        current?.userId,
      );
    }
    if (input.phone !== undefined && input.phone !== current?.phone) {
      const clash = await tx.teacher.findUnique({
        where: { phone: input.phone },
        select: { id: true },
      });
      if (clash) throw duplicateField('phone', 'Another teacher already has this phone number.');
    }
  }

  private async findOrThrow(tx: Tx | PrismaService, id: string): Promise<TeacherWithUser> {
    const row = await tx.teacher.findUnique({ where: { id }, include: { user: true } });
    if (!row) throw notFound();
    return row;
  }
}
