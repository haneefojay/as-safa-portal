import { Injectable, Logger } from '@nestjs/common';
import {
  AuditAction,
  AuditEntity,
  type AuthUser,
  type ChangePasswordRequest,
  ErrorCode,
  type LoginRequest,
  maskPhone,
  type MeResponse,
  newPasswordProblems,
  normaliseLoginId,
  PASSWORD_PROBLEM_MESSAGES,
  Role,
} from '@asafa/shared';
import { type AuthContext } from '../../common/http/auth-context';
import { AppException } from '../../infra/http/app.exception';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { LoginThrottleService } from './login-throttle.service';
import { PasswordService } from './password.service';
import { SessionService } from './session.service';

export const INVALID_CREDENTIALS_MESSAGE = 'Incorrect login details.';

interface ClientMeta {
  ip?: string;
  userAgent?: string;
}

interface UserForAuth {
  id: string;
  role: Role;
  loginId: string;
  displayName: string | null;
  mustChangePassword: boolean;
}

export function toAuthUser(user: UserForAuth): AuthUser {
  return {
    id: user.id,
    role: user.role,
    displayName: user.displayName ?? user.loginId,
    mustChangePassword: user.mustChangePassword,
  };
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly throttle: LoginThrottleService,
    private readonly audit: AuditService,
  ) {}

  async login(input: LoginRequest, meta: ClientMeta): Promise<{ sid: string; user: AuthUser }> {
    const ip = meta.ip ?? 'unknown';
    if (await this.throttle.isIpBlocked(ip)) {
      throw new AppException(
        429,
        ErrorCode.RATE_LIMITED,
        'Too many login attempts. Please wait a few minutes and try again.',
      );
    }

    const loginId = normaliseLoginId(input.loginId);
    if (await this.throttle.isLocked(loginId)) {
      throw new AppException(
        423,
        ErrorCode.ACCOUNT_TEMPORARILY_LOCKED,
        'Too many failed attempts. Try again in 15 minutes or ask the school office.',
      );
    }

    const user = await this.prisma.user.findUnique({ where: { loginId } });
    // Always run one argon2 verify so an unknown Login ID takes as long as a wrong password.
    const ok = await this.passwords.verify(
      user?.passwordHash ?? this.passwords.dummyHash,
      input.password,
    );

    if (!user || !ok || user.status !== 'ACTIVE') {
      await this.throttle.registerFailure(loginId, ip);
      this.logger.warn(
        {
          action: AuditAction.AUTH_LOGIN_FAILED,
          loginId: loginId.startsWith('+') ? maskPhone(loginId) : loginId,
          reason: !user ? 'unknown' : !ok ? 'password' : 'revoked',
          ip: meta.ip,
        },
        'Login failed',
      );
      throw new AppException(401, ErrorCode.INVALID_CREDENTIALS, INVALID_CREDENTIALS_MESSAGE);
    }

    await this.throttle.clearFailures(loginId);
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
      });
      await this.audit.record(tx, {
        actor: { userId: user.id, role: user.role },
        action: AuditAction.AUTH_LOGIN_SUCCESS,
        entityType: AuditEntity.USER,
        entityId: user.id,
      });
      return row;
    });

    const sid = await this.sessions.create(updated, meta);
    return { sid, user: toAuthUser(updated) };
  }

  async logout(sid: string | undefined): Promise<void> {
    if (sid) await this.sessions.destroy(sid);
  }

  async me(auth: AuthContext): Promise<MeResponse> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: auth.userId },
      include: { student: true, teacher: true },
    });
    const base = { ...toAuthUser(user), loginId: user.loginId };
    if (user.role === Role.STUDENT && user.student) {
      const { firstName, middleName, lastName, admissionNumber } = user.student;
      return {
        user: base,
        // className arrives with enrollments (BE-2.4).
        profile: {
          kind: 'STUDENT',
          firstName,
          middleName,
          lastName,
          admissionNumber,
          className: null,
        },
      };
    }
    if (user.role === Role.TEACHER && user.teacher) {
      const { firstName, lastName } = user.teacher;
      return {
        user: base,
        profile: { kind: 'TEACHER', firstName, lastName, teacherNumber: user.loginId },
      };
    }
    return { user: base, profile: { kind: 'ADMIN' } };
  }

  /**
   * ADR-0005: verify the current password, apply the rules, end every session of the user and
   * issue a fresh one for this device.
   */
  async changePassword(
    auth: AuthContext,
    input: ChangePasswordRequest,
    meta: ClientMeta,
  ): Promise<{ sid: string; user: AuthUser }> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: auth.userId } });
    if (!(await this.passwords.verify(user.passwordHash, input.currentPassword))) {
      throw new AppException(
        400,
        ErrorCode.INVALID_CURRENT_PASSWORD,
        'Your current password is not correct.',
        [{ path: ['currentPassword'], message: 'Your current password is not correct.' }],
      );
    }
    const problems = newPasswordProblems(input.newPassword, {
      loginId: user.loginId,
      currentPassword: input.currentPassword,
    });
    const [firstProblem] = problems;
    if (firstProblem) {
      throw new AppException(
        400,
        ErrorCode.WEAK_PASSWORD,
        PASSWORD_PROBLEM_MESSAGES[firstProblem],
        problems.map((problem) => ({
          path: ['newPassword'],
          message: PASSWORD_PROBLEM_MESSAGES[problem],
        })),
      );
    }

    const passwordHash = await this.passwords.hash(input.newPassword);
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.user.update({
        where: { id: user.id },
        data: { passwordHash, mustChangePassword: false, passwordChangedAt: new Date() },
      });
      await this.audit.record(tx, {
        actor: { userId: user.id, role: user.role },
        action: AuditAction.USER_PASSWORD_CHANGED,
        entityType: AuditEntity.USER,
        entityId: user.id,
        meta: { firstChange: user.mustChangePassword },
      });
      return row;
    });

    await this.sessions.destroyAllForUser(user.id);
    const sid = await this.sessions.create(updated, meta);
    return { sid, user: toAuthUser(updated) };
  }
}
