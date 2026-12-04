import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { type Request, type Response } from 'express';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  changePasswordRequestSchema,
  loginRequestSchema,
  loginResponseSchema,
  meResponseSchema,
  ROLES,
  type Role,
} from '@asafa/shared';
import {
  AllowDuringPasswordChange,
  type AuthContext,
  CurrentUser,
  Public,
  Roles,
} from '../../common/decorators/auth.decorators';
import { EnvService } from '../../config/env.service';
import { clearSessionCookie, readSessionCookie, setSessionCookie } from './auth-cookie';
import { AuthService } from './auth.service';

class LoginDto extends createZodDto(loginRequestSchema) {}
class ChangePasswordDto extends createZodDto(changePasswordRequestSchema) {}
class LoginResponseDto extends createZodDto(loginResponseSchema) {}
class MeResponseDto extends createZodDto(meResponseSchema) {}

const ANY_ROLE = ROLES as [Role, ...Role[]];

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly env: EnvService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Log in with Login ID and password; sets the session cookie' })
  @ZodResponse({ type: LoginResponseDto })
  async login(
    @Body() body: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponseDto> {
    const { sid, user } = await this.auth.login(body, clientMeta(req));
    setSessionCookie(res, sid, this.env.isProduction);
    res.setHeader('Cache-Control', 'no-store');
    return { user };
  }

  @Roles(...ANY_ROLE)
  @AllowDuringPasswordChange()
  @Post('logout')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete the session and clear the cookie' })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logout(readSessionCookie(req.cookies));
    clearSessionCookie(res, this.env.isProduction);
  }

  @Roles(...ANY_ROLE)
  @AllowDuringPasswordChange()
  @Get('me')
  @ApiOperation({ summary: 'Current user and role-specific profile summary' })
  @ZodResponse({ type: MeResponseDto })
  async me(
    @CurrentUser() user: AuthContext,
    @Res({ passthrough: true }) res: Response,
  ): Promise<MeResponseDto> {
    res.setHeader('Cache-Control', 'no-store');
    return this.auth.me(user);
  }

  @Roles(...ANY_ROLE)
  @AllowDuringPasswordChange()
  @Post('change-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'Change password; ends other sessions and issues a new one' })
  @ZodResponse({ type: LoginResponseDto })
  async changePassword(
    @CurrentUser() current: AuthContext,
    @Body() body: ChangePasswordDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponseDto> {
    const { sid, user } = await this.auth.changePassword(current, body, clientMeta(req));
    setSessionCookie(res, sid, this.env.isProduction);
    return { user };
  }
}

function clientMeta(req: Request): { ip?: string; userAgent?: string } {
  return { ip: req.ip, userAgent: req.get('user-agent') };
}
