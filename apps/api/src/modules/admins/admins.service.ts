import { Injectable } from '@nestjs/common';
import {
  type Admin,
  type AdminListQuery,
  type AdminWithPassword,
  AuditAction,
  AuditEntity,
  type CreateAdminRequest,
  ErrorCode,
  type Paginated,
  Role,
  toSkipTake,
  type UpdateAdminRequest,
} from '@asafa/shared';
import { type AuthContext } from '../../common/http/auth-context';
import { type Prisma, type User } from '../../generated/prisma/client';
import { AppException } from '../../infra/http/app.exception';
import { PrismaService, type Tx } from '../../infra/prisma/prisma.service';
import { type AuditActor, AuditService } from '../audit/audit.service';
import { notFound } from '../auth/policy.service';
import { SettingsService } from '../settings/settings.service';
import { UserAccountsService } from '../users/user-accounts.service';

/** Serialises admin-count checks so two creates cannot both pass the limit. */
const ADMIN_LIMIT_LOCK = 4_201_001;

function toAdmin(user: User): Admin {
  return {
    id: user.id,
    username: user.loginId,
    displayName: user.displayName ?? user.loginId,
    status: user.status,
    mustChangePassword: user.mustChangePassword,
    lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
    createdAt: user.createdAt.toISOString(),
  };
}

const actorOf = (auth: AuthContext): AuditActor => ({ userId: auth.userId, role: auth.role });
const ref = (id: string) => ({ entityType: AuditEntity.USER, entityId: id });

/** Admin accounts, managed by the Super Admin (BE-1.3). */
@Injectable()
export class AdminsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: UserAccountsService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  /** `limits.maxAdmins` school setting (BE-4.1); only the Super Admin can change it. */
  maxAdmins(db: Tx | PrismaService = this.prisma): Promise<number> {
    return this.settings.get('limits.maxAdmins', db);
  }

  async list(query: AdminListQuery): Promise<Paginated<Admin>> {
    const where: Prisma.UserWhereInput = {
      role: Role.ADMIN,
      status: query.status,
      ...(query.q
        ? {
            OR: [
              { loginId: { contains: query.q, mode: 'insensitive' } },
              { displayName: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({ where, orderBy: { displayName: 'asc' }, ...toSkipTake(query) }),
      this.prisma.user.count({ where }),
    ]);
    return { items: rows.map(toAdmin), page: query.page, pageSize: query.pageSize, total };
  }

  async create(auth: AuthContext, input: CreateAdminRequest): Promise<AdminWithPassword> {
    const { password, passwordHash } = await this.accounts.newTemporaryPassword();
    const user = await this.prisma.$transaction(async (tx) => {
      await this.assertBelowLimit(tx);
      await this.accounts.assertLoginIdFree(tx, input.username, 'username');
      const created = await tx.user.create({
        data: {
          role: Role.ADMIN,
          loginId: input.username,
          displayName: input.displayName,
          passwordHash,
          mustChangePassword: true,
        },
      });
      await this.audit.record(tx, {
        actor: actorOf(auth),
        action: AuditAction.ADMIN_CREATED,
        ...ref(created.id),
        after: { username: created.loginId, displayName: input.displayName },
      });
      return created;
    });
    return { admin: toAdmin(user), temporaryPassword: password };
  }

  async update(auth: AuthContext, id: string, input: UpdateAdminRequest): Promise<Admin> {
    const user = await this.prisma.$transaction(async (tx) => {
      const before = await this.findAdmin(tx, id);
      const updated = await tx.user.update({
        where: { id },
        data: { displayName: input.displayName },
      });
      await this.audit.record(tx, {
        actor: actorOf(auth),
        action: AuditAction.ADMIN_UPDATED,
        ...ref(id),
        before: { displayName: before.displayName },
        after: { displayName: updated.displayName },
      });
      return updated;
    });
    return toAdmin(user);
  }

  async resetPassword(auth: AuthContext, id: string): Promise<string> {
    await this.findAdmin(this.prisma, id);
    return this.accounts.resetPassword(actorOf(auth), id, ref(id));
  }

  async revoke(auth: AuthContext, id: string): Promise<Admin> {
    if (id === auth.userId) {
      throw new AppException(
        409,
        ErrorCode.CANNOT_REVOKE_SELF,
        'You cannot revoke your own access.',
      );
    }
    const user = await this.prisma.$transaction(async (tx) => {
      const before = await this.findAdmin(tx, id);
      const updated = await tx.user.update({ where: { id }, data: { status: 'REVOKED' } });
      if (before.status !== 'REVOKED') {
        await this.audit.record(tx, {
          actor: actorOf(auth),
          action: AuditAction.ADMIN_REVOKED,
          ...ref(id),
          before: { status: before.status },
          after: { status: 'REVOKED' },
        });
      }
      return updated;
    });
    await this.accounts.endAllSessions(id);
    return toAdmin(user);
  }

  /** Back to ACTIVE with a new generated password, in one step (Haneef, 3 Dec 2026). */
  async restore(auth: AuthContext, id: string): Promise<AdminWithPassword> {
    const { password, passwordHash } = await this.accounts.newTemporaryPassword();
    const user = await this.prisma.$transaction(async (tx) => {
      const before = await this.findAdmin(tx, id);
      if (before.status === 'ACTIVE') {
        throw new AppException(409, ErrorCode.CONFLICT, 'This Admin is already active.');
      }
      await this.assertBelowLimit(tx);
      await tx.user.update({ where: { id }, data: { status: 'ACTIVE' } });
      await this.audit.record(tx, {
        actor: actorOf(auth),
        action: AuditAction.USER_RESTORED,
        ...ref(id),
        before: { status: before.status },
        after: { status: 'ACTIVE' },
      });
      await this.accounts.resetPasswordInTx(tx, actorOf(auth), id, passwordHash, ref(id));
      return tx.user.findUniqueOrThrow({ where: { id } });
    });
    await this.accounts.endAllSessions(id);
    return { admin: toAdmin(user), temporaryPassword: password };
  }

  private async assertBelowLimit(tx: Tx): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ADMIN_LIMIT_LOCK})`;
    const active = await tx.user.count({ where: { role: Role.ADMIN, status: 'ACTIVE' } });
    const max = await this.maxAdmins(tx);
    if (active >= max) {
      throw new AppException(
        409,
        ErrorCode.ADMIN_LIMIT_REACHED,
        `The school can have at most ${max} active Admins. Revoke one first.`,
      );
    }
  }

  private async findAdmin(tx: Tx | PrismaService, id: string): Promise<User> {
    const user = await tx.user.findUnique({ where: { id } });
    if (!user || user.role !== Role.ADMIN) throw notFound();
    return user;
  }
}
