import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AuthGuard } from './guards/auth.guard';
import { CsrfGuard } from './guards/csrf.guard';
import { PasswordChangeGuard } from './guards/password-change.guard';
import { RolesGuard } from './guards/roles.guard';
import { LoginThrottleService } from './login-throttle.service';
import { PasswordService } from './password.service';
import { PolicyService } from './policy.service';
import { SessionService } from './session.service';

/**
 * Global guards run in this order (BE-1.1): CSRF, session, forced password change, roles.
 * Global so user-management modules can use sessions, passwords and the policy.
 */
@Global()
@Module({
  controllers: [AuthController],
  providers: [
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: PasswordChangeGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    AuthService,
    LoginThrottleService,
    PasswordService,
    PolicyService,
    SessionService,
  ],
  exports: [LoginThrottleService, PasswordService, PolicyService, SessionService],
})
export class AuthModule {}
