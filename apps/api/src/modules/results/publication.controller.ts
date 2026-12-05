import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  editWindowRequestSchema,
  publicationSchema,
  publishReadyRequestSchema,
  publishReadyResponseSchema,
  publishRequestSchema,
  publishSmsPreviewSchema,
  unpublishRequestSchema,
} from '@asafa/shared';
import { type AuthContext, CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { PublishSmsService } from './publish-sms.service';
import { PublishService } from './publish.service';

class PublicationDto extends createZodDto(publicationSchema) {}
class PublishRequestDto extends createZodDto(publishRequestSchema) {}
class UnpublishRequestDto extends createZodDto(unpublishRequestSchema) {}
class EditWindowRequestDto extends createZodDto(editWindowRequestSchema) {}
class PublishReadyRequestDto extends createZodDto(publishReadyRequestSchema) {}
class PublishReadyResponseDto extends createZodDto(publishReadyResponseSchema) {}
class PublishSmsPreviewDto extends createZodDto(publishSmsPreviewSchema) {}

const uuid = new ParseUUIDPipe({ version: '4' });
const IDEMPOTENCY_HEADER = {
  name: 'Idempotency-Key',
  required: true,
  description: 'A UUID; reuse it on retry',
};

/**
 * BE-4.5: publish per class per term (ADR-0010). Admins only: teachers cannot publish.
 * BE-6.3: publishing texts parents; the SMS preview shows who and what first.
 */
@ApiTags('results')
@Roles('ADMIN', 'SUPER_ADMIN')
@Controller()
export class PublicationController {
  constructor(
    private readonly publishing: PublishService,
    private readonly publishSms: PublishSmsService,
  ) {}

  @Get('classes/:classId/terms/:termId/publication')
  @ApiOperation({ summary: 'Publication status, version, who and when' })
  @ZodResponse({ type: PublicationDto })
  get(
    @Param('classId', uuid) classId: string,
    @Param('termId', uuid) termId: string,
  ): Promise<PublicationDto> {
    return this.publishing.get({ classId, termId });
  }

  @Get('classes/:classId/terms/:termId/publication/sms-preview')
  @ApiOperation({
    summary: 'Who publishing now would text (ADR-0020), with the message and estimated units',
  })
  @ZodResponse({ type: PublishSmsPreviewDto })
  smsPreview(
    @Param('classId', uuid) classId: string,
    @Param('termId', uuid) termId: string,
  ): Promise<PublishSmsPreviewDto> {
    return this.publishSms.preview(classId, termId);
  }

  @Post('classes/:classId/terms/:termId/publish')
  @HttpCode(200)
  @ApiHeader(IDEMPOTENCY_HEADER)
  @ApiOperation({ summary: 'Publish (409 RESULTS_INCOMPLETE unless forced with a reason)' })
  @ZodResponse({ type: PublicationDto })
  publish(
    @CurrentUser() user: AuthContext,
    @Param('classId', uuid) classId: string,
    @Param('termId', uuid) termId: string,
    @Body() body: PublishRequestDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ): Promise<PublicationDto> {
    return this.publishing.publish(user, { classId, termId }, body, idempotencyKey);
  }

  @Post('classes/:classId/terms/:termId/unpublish')
  @HttpCode(200)
  @ApiOperation({ summary: 'Unpublish with a reason; teachers can edit again' })
  @ZodResponse({ type: PublicationDto })
  unpublish(
    @CurrentUser() user: AuthContext,
    @Param('classId', uuid) classId: string,
    @Param('termId', uuid) termId: string,
    @Body() body: UnpublishRequestDto,
  ): Promise<PublicationDto> {
    return this.publishing.unpublish(user, { classId, termId }, body);
  }

  @Post('classes/:classId/terms/:termId/edit-window')
  @HttpCode(200)
  @ApiOperation({ summary: 'Let teachers correct a closed term until a time (max 7 days)' })
  @ZodResponse({ type: PublicationDto })
  editWindow(
    @CurrentUser() user: AuthContext,
    @Param('classId', uuid) classId: string,
    @Param('termId', uuid) termId: string,
    @Body() body: EditWindowRequestDto,
  ): Promise<PublicationDto> {
    return this.publishing.grantEditWindow(user, { classId, termId }, body);
  }

  @Post('terms/:termId/publish-ready')
  @HttpCode(200)
  @ApiHeader(IDEMPOTENCY_HEADER)
  @ApiOperation({ summary: 'Publish every ready class of the term; one result per class' })
  @ZodResponse({ type: PublishReadyResponseDto })
  publishReady(
    @CurrentUser() user: AuthContext,
    @Param('termId', uuid) termId: string,
    @Body() body: PublishReadyRequestDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ): Promise<PublishReadyResponseDto> {
    return this.publishing.publishReady(user, termId, body, idempotencyKey);
  }
}
