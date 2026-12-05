import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  announcementListQuerySchema,
  announcementListSchema,
  announcementPreviewRequestSchema,
  announcementPreviewSchema,
  announcementSchema,
  announcementSendRequestSchema,
} from '@asafa/shared';
import { type AuthContext, CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { AnnouncementsService } from './announcements.service';

class AnnouncementPreviewRequestDto extends createZodDto(announcementPreviewRequestSchema) {}
class AnnouncementPreviewDto extends createZodDto(announcementPreviewSchema) {}
class AnnouncementSendRequestDto extends createZodDto(announcementSendRequestSchema) {}
class AnnouncementDto extends createZodDto(announcementSchema) {}
class AnnouncementListQueryDto extends createZodDto(announcementListQuerySchema) {}
class AnnouncementListDto extends createZodDto(announcementListSchema) {}

/**
 * BE-6.4: SMS announcements to parents. Admins see the history; only the Super Admin previews
 * and sends (Q11, Haneef 5 Dec 2026).
 */
@ApiTags('sms')
@Roles('ADMIN', 'SUPER_ADMIN')
@Controller('announcements')
export class AnnouncementsController {
  constructor(private readonly announcements: AnnouncementsService) {}

  @Post('preview')
  @Roles('SUPER_ADMIN')
  @HttpCode(200)
  @ApiOperation({ summary: 'The text as it will be sent, its SMS units and the recipients' })
  @ZodResponse({ type: AnnouncementPreviewDto })
  preview(@Body() body: AnnouncementPreviewRequestDto): Promise<AnnouncementPreviewDto> {
    return this.announcements.preview(body);
  }

  @Post()
  @Roles('SUPER_ADMIN')
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'A UUID; reuse it on retry' })
  @ApiOperation({ summary: 'Send an announcement to every parent (one text per phone)' })
  @ZodResponse({ status: 201, type: AnnouncementDto })
  send(
    @CurrentUser() user: AuthContext,
    @Body() body: AnnouncementSendRequestDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ): Promise<AnnouncementDto> {
    return this.announcements.send(user, body, idempotencyKey);
  }

  @Get()
  @ApiOperation({ summary: 'Announcements, newest first, with text counts by status' })
  @ZodResponse({ type: AnnouncementListDto })
  list(@Query() query: AnnouncementListQueryDto): Promise<AnnouncementListDto> {
    return this.announcements.list(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One announcement with its text counts by status' })
  @ZodResponse({ type: AnnouncementDto })
  get(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string): Promise<AnnouncementDto> {
    return this.announcements.get(id);
  }
}
