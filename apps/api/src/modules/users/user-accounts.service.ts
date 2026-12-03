import { Injectable } from '@nestjs/common';
import { AuditAction, type AuditEntity, ErrorCode } from '@asafa/shared';
import { AppException } from '../../infra/http/app.exception';
import { PrismaService, type Tx } from '../../infra/prisma/prisma.service';
import { type AuditActor, AuditService } from '../audit/audit.service';
import { LoginThrottleService } from '../auth/login-throttle.service';
import { PasswordService } from '../auth/password.service';
import { SessionService } from '../auth/session.service';

export interface EntityRef {
  entityType: AuditEntity;
  entityId: string;
}

/** 409 for a Login ID already used by anyone (ADR-0006: unique across all roles). */
export function duplicateField(field: string, message: string): AppException {
  return new AppException(409, ErrorCode.DUPLICATE_FIELD, message, [{ path: [field], message }]);
}

/**
 * Account operations shared by Admins, students and teachers: generated passwords, resets,
 * revocation and lockout. Sessions are destroyed after the transaction commits, so a failed
 * change never logs anybody out.
 */
@Injectable()
export class UserAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly throttle: LoginThrottleService,
    private readonly audit: AuditService,
  ) {}

  /** A new 6-character password and its hash. The password is returned to the Admin once. */
  async newTemporaryPassword(): Promise<{ password: string; passwordHash: string }> {
    const password = this.passwords.generate();
    return { password, passwordHash: await this.passwords.hash(password) };
  }

  async assertLoginIdFree(
    tx: Tx,
    loginId: string,
    field: string,
    exceptUserId?: string,
  ): Promise<void> {
    const existing = await tx.user.findUnique({ where: { loginId }, select: { id: true } });
    if (existing && existing.id !== exceptUserId) {
      throw duplicateField(field, 'This Login ID is already used by another account.');
    }
  }

  /** New generated password, forced change at next login, every session ended. */
  async resetPassword(actor: AuditActor, userId: string, ref: EntityRef): Promise<string> {
    const { password, passwordHash } = await this.newTemporaryPassword();
    await this.prisma.$transaction(async (tx) => {
      await this.resetPasswordInTx(tx, actor, userId, passwordHash, ref);
    });
    await this.sessions.destroyAllForUser(userId);
    return password;
  }

  async resetPasswordInTx(
    tx: Tx,
    actor: AuditActor,
    userId: string,
    passwordHash: string,
    ref: EntityRef,
  ): Promise<void> {
    await tx.user.update({
      where: { id: userId },
      data: { passwordHash, mustChangePassword: true },
    });
    await this.audit.record(tx, {
      actor,
      action: AuditAction.USER_PASSWORD_RESET,
      entityType: ref.entityType,
      entityId: ref.entityId,
      meta: { userId },
    });
  }

  async clearLockout(
    actor: AuditActor,
    user: { id: string; loginId: string },
    ref: EntityRef,
  ): Promise<void> {
    await this.throttle.clearLockout(user.loginId);
    await this.prisma.$transaction(async (tx) => {
      await this.audit.record(tx, {
        actor,
        action: AuditAction.AUTH_LOCKOUT_CLEARED,
        entityType: ref.entityType,
        entityId: ref.entityId,
        meta: { userId: user.id },
      });
    });
  }

  /** Call after the transaction that set the user to REVOKED has committed. */
  async endAllSessions(userId: string): Promise<void> {
    await this.sessions.destroyAllForUser(userId);
  }
}
