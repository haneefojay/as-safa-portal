import { timingSafeEqual } from 'node:crypto';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiExcludeEndpoint, ApiOperation, ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  ErrorCode,
  smsBalanceSchema,
  smsLogItemSchema,
  smsLogListSchema,
  smsLogQuerySchema,
  smsLogSummaryQuerySchema,
  smsRetryFailedRequestSchema,
  smsRetryFailedResponseSchema,
  smsStatusCountsSchema,
} from '@asafa/shared';
import {
  type AuthContext,
  CurrentUser,
  Public,
  Roles,
  SkipCsrf,
} from '../../common/decorators/auth.decorators';
import { EnvService } from '../../config/env.service';
import { AppException } from '../../infra/http/app.exception';
import { notFound, PolicyService } from '../auth/policy.service';
import { SMS_PROVIDER, type SmsProvider } from './providers/sms-provider';
import { SmsSendService } from './sms-send.service';
import { SmsService } from './sms.service';

class SmsLogQueryDto extends createZodDto(smsLogQuerySchema) {}
class SmsLogListDto extends createZodDto(smsLogListSchema) {}
class SmsLogItemDto extends createZodDto(smsLogItemSchema) {}
class SmsLogSummaryQueryDto extends createZodDto(smsLogSummaryQuerySchema) {}
class SmsStatusCountsDto extends createZodDto(smsStatusCountsSchema) {}
class SmsRetryFailedRequestDto extends createZodDto(smsRetryFailedRequestSchema) {}
class SmsRetryFailedResponseDto extends createZodDto(smsRetryFailedResponseSchema) {}
class SmsBalanceDto extends createZodDto(smsBalanceSchema) {}

const uuid = new ParseUUIDPipe({ version: '4' });

/** BE-6.1: the SMS log for Admins. Phones masked; parent tokens never shown. */
@ApiTags('sms')
@Roles('ADMIN', 'SUPER_ADMIN')
@Controller()
export class SmsLogsController {
  constructor(
    private readonly sms: SmsService,
    @Inject(SMS_PROVIDER) private readonly provider: SmsProvider,
    private readonly policy: PolicyService,
  ) {}

  @Get('sms-logs')
  @ApiOperation({ summary: 'SMS log, newest first (phone masked, results token hidden)' })
  @ZodResponse({ type: SmsLogListDto })
  list(@Query() query: SmsLogQueryDto): Promise<SmsLogListDto> {
    return this.sms.list(query);
  }

  @Get('sms-logs/summary')
  @ApiOperation({ summary: 'Counts by status, for one publish or announcement' })
  @ZodResponse({ type: SmsStatusCountsDto })
  summary(@Query() query: SmsLogSummaryQueryDto): Promise<SmsStatusCountsDto> {
    return this.sms.summary(query);
  }

  @Post('sms-logs/retry-failed')
  @HttpCode(200)
  @ApiOperation({ summary: 'Re-queue every FAILED text of one publish or announcement' })
  @ZodResponse({ type: SmsRetryFailedResponseDto })
  async retryFailed(
    @CurrentUser() user: AuthContext,
    @Body() body: SmsRetryFailedRequestDto,
  ): Promise<SmsRetryFailedResponseDto> {
    if (body.kind === 'ANNOUNCEMENT') this.policy.assertCanSendAnnouncements(user);
    return { requeued: await this.sms.retryFailed(body.kind, body.sourceId) };
  }

  @Post('sms-logs/:id/retry')
  @HttpCode(200)
  @ApiOperation({ summary: 'Re-queue one FAILED text (409 SMS_NOT_RETRYABLE otherwise)' })
  @ZodResponse({ type: SmsLogItemDto })
  retry(@CurrentUser() user: AuthContext, @Param('id', uuid) id: string): Promise<SmsLogItemDto> {
    return this.sms.retry(id, (kind) => {
      if (kind === 'ANNOUNCEMENT') this.policy.assertCanSendAnnouncements(user);
    });
  }

  @Get('sms/balance')
  @ApiOperation({ summary: "Provider balance, or null if the provider can't report it" })
  @ZodResponse({ type: SmsBalanceDto })
  async balance(): Promise<SmsBalanceDto> {
    return { balance: (await this.provider.getBalance?.()) ?? null };
  }
}

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Delivery reports from the provider (ADR-0013). Authenticated by the shared secret in the path
 * (env `SMS_WEBHOOK_SECRET`); a wrong secret or provider is a plain 404. No session, so no CSRF.
 */
@ApiTags('sms')
@Controller('public/sms')
export class SmsDeliveryController {
  constructor(
    private readonly sender: SmsSendService,
    private readonly env: EnvService,
    @Inject(SMS_PROVIDER) private readonly provider: SmsProvider,
  ) {}

  @Public()
  @SkipCsrf()
  @Post('delivery/:provider/:secret')
  @HttpCode(200)
  @ApiExcludeEndpoint()
  async delivery(
    @Param('provider') providerName: string,
    @Param('secret') secret: string,
    @Body() body: unknown,
  ): Promise<{ updated: number }> {
    if (
      providerName !== this.provider.name ||
      !this.provider.parseDeliveryReport ||
      !sameSecret(secret, this.env.get('SMS_WEBHOOK_SECRET'))
    ) {
      throw notFound();
    }
    let reports;
    try {
      reports = this.provider.parseDeliveryReport(body);
    } catch {
      throw new AppException(400, ErrorCode.BAD_REQUEST, 'Unreadable delivery report.');
    }
    return { updated: await this.sender.applyDeliveryReports(reports) };
  }
}
