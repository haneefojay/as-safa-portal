import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { type Request } from 'express';
import { ErrorCode } from '@asafa/shared';
import { IS_PUBLIC_KEY } from '../../../common/decorators/auth.decorators';
import { AppException } from '../../../infra/http/app.exception';
import { readSessionCookie } from '../auth-cookie';
import { SessionService } from '../session.service';

/** Loads the session from the cookie into `req.auth`. Every non-public route needs one. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<Request>();
    const sid = readSessionCookie(req.cookies);
    const session = sid ? await this.sessions.get(sid) : null;
    if (!session) {
      throw new AppException(401, ErrorCode.UNAUTHENTICATED, 'Please log in.');
    }
    await this.sessions.touch(session);
    req.auth = {
      userId: session.userId,
      role: session.role,
      mustChangePassword: session.mustChangePassword,
      sessionHash: session.hash,
    };
    return true;
  }
}
