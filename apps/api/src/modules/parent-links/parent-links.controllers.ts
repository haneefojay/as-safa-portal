import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  type StreamableFile,
} from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { type Request, type Response } from 'express';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  parentLinkVerifyRequestSchema,
  publicReportCardSchema,
  smsLogItemSchema,
} from '@asafa/shared';
import {
  type AuthContext,
  CurrentUser,
  Public,
  Roles,
} from '../../common/decorators/auth.decorators';
import { fileResponse, PDF_CONTENT_TYPE } from '../../common/http/file-response';
import { EnvService } from '../../config/env.service';
import { ReportCardPdfService } from '../report-cards/report-card-pdf.service';
import {
  PARENT_VERIFY_COOKIE,
  PARENT_VERIFY_TTL_SECONDS,
  ParentLinkService,
  toPublicReportCard,
} from './parent-link.service';
import { PublicRateLimiter } from './public-rate-limit.service';

class PublicReportCardDto extends createZodDto(publicReportCardSchema) {}
class ParentLinkVerifyRequestDto extends createZodDto(parentLinkVerifyRequestSchema) {}
class SmsLogItemDto extends createZodDto(smsLogItemSchema) {}

const IDEMPOTENCY_HEADER = {
  name: 'Idempotency-Key',
  required: true,
  description: 'A UUID; reuse it on retry',
};

/** ADR-0014: 30 requests per minute per IP across the parent results routes. */
export const PARENT_RESULTS_RATE_LIMIT = 30;
const RATE_WINDOW_SECONDS = 60;

/** On every parent results response, errors included (ADR-0014). */
function privateHeaders(res: Response): void {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Referrer-Policy', 'no-referrer');
}

/**
 * Parent results page data (BE-6.2). No login: the token is the key. Unknown, revoked and
 * unpublished tokens all get the same 404.
 */
@ApiTags('public')
@Controller('public/results')
export class ParentResultsController {
  constructor(
    private readonly links: ParentLinkService,
    private readonly pdfs: ReportCardPdfService,
    private readonly limiter: PublicRateLimiter,
    private readonly env: EnvService,
  ) {}

  private async guard(req: Request, res: Response): Promise<void> {
    privateHeaders(res);
    await this.limiter.hit(
      `rate:parent-results:${req.ip ?? 'unknown'}`,
      PARENT_RESULTS_RATE_LIMIT,
      RATE_WINDOW_SECONDS,
    );
  }

  @Public()
  @Get(':token')
  @ApiOperation({ summary: "A parent's view of one published report card (no ids)" })
  @ZodResponse({ type: PublicReportCardDto })
  async get(
    @Param('token') token: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PublicReportCardDto> {
    await this.guard(req, res);
    const resolved = await this.links.open(token, req.cookies);
    return toPublicReportCard(resolved.sourced.card);
  }

  @Public()
  @Get(':token/pdf')
  @ApiOperation({ summary: 'The same report card as a PDF' })
  @ApiProduces(PDF_CONTENT_TYPE)
  async pdf(
    @Param('token') token: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    await this.guard(req, res);
    const resolved = await this.links.open(token, req.cookies);
    const pdf = await this.pdfs.forParent(resolved.sourced);
    const file = fileResponse(res, { type: PDF_CONTENT_TYPE, ...pdf, disposition: 'attachment' });
    privateHeaders(res);
    return file;
  }

  @Public()
  @Post(':token/verify')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Admission Number check (only when switched on); sets a 30-minute cookie',
  })
  async verify(
    @Param('token') token: string,
    @Body() body: ParentLinkVerifyRequestDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.guard(req, res);
    const value = await this.links.verify(token, body.admissionNumber);
    res.cookie(PARENT_VERIFY_COOKIE, value, {
      httpOnly: true,
      secure: this.env.isProduction,
      sameSite: 'lax',
      path: '/',
      maxAge: PARENT_VERIFY_TTL_SECONDS * 1000,
    });
  }
}

/** Admin: rotate one student's results link and text it again (BE-6.2). */
@ApiTags('sms')
@Roles('ADMIN', 'SUPER_ADMIN')
@Controller()
export class ParentLinksController {
  constructor(private readonly links: ParentLinkService) {}

  @Post('enrollments/:enrollmentId/terms/:termId/parent-link/resend')
  @HttpCode(200)
  @ApiHeader(IDEMPOTENCY_HEADER)
  @ApiOperation({ summary: "New results link, texted to the parent's current phone" })
  @ZodResponse({ type: SmsLogItemDto })
  resend(
    @CurrentUser() user: AuthContext,
    @Param('enrollmentId', new ParseUUIDPipe({ version: '4' })) enrollmentId: string,
    @Param('termId', new ParseUUIDPipe({ version: '4' })) termId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ): Promise<SmsLogItemDto> {
    return this.links.resend(user, enrollmentId, termId, idempotencyKey);
  }
}
