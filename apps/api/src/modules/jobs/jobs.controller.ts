import {
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { type Response } from 'express';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { jobStartedSchema, jobStatusSchema } from '@asafa/shared';
import { type AuthContext, CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { fileResponse, PDF_CONTENT_TYPE } from '../../common/http/file-response';
import { JobsService } from './jobs.service';

class JobStartedDto extends createZodDto(jobStartedSchema) {}
class JobStatusDto extends createZodDto(jobStatusSchema) {}

const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('report-cards')
@Roles('ADMIN', 'SUPER_ADMIN')
@Controller('classes')
export class BulkReportCardsController {
  constructor(private readonly jobs: JobsService) {}

  @Post(':classId/terms/:termId/report-cards/bulk-pdf')
  @HttpCode(202)
  @ApiOperation({
    summary: "Start printing a class's report cards (one PDF, a page per student); poll the job",
  })
  @ZodResponse({ status: 202, type: JobStartedDto })
  start(
    @CurrentUser() user: AuthContext,
    @Param('classId', uuid) classId: string,
    @Param('termId', uuid) termId: string,
  ): Promise<JobStartedDto> {
    return this.jobs.startBulkReportCards(user, classId, termId);
  }
}

/** Jobs are visible only to the Admin who started them (404 for anyone else). */
@ApiTags('jobs')
@Roles('ADMIN', 'SUPER_ADMIN')
@Controller('jobs')
export class JobsController {
  constructor(private readonly jobs: JobsService) {}

  @Get(':jobId')
  @ApiOperation({ summary: 'Job state and progress; `downloadUrl` once completed' })
  @ZodResponse({ type: JobStatusDto })
  status(
    @CurrentUser() user: AuthContext,
    @Param('jobId', uuid) jobId: string,
  ): Promise<JobStatusDto> {
    return this.jobs.status(user, jobId);
  }

  @Get(':jobId/download')
  @ApiOperation({ summary: 'The finished file (kept for 24 hours)' })
  @ApiProduces(PDF_CONTENT_TYPE)
  async download(
    @CurrentUser() user: AuthContext,
    @Param('jobId', uuid) jobId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const file = await this.jobs.download(user, jobId);
    return fileResponse(res, { type: PDF_CONTENT_TYPE, ...file, disposition: 'attachment' });
  }
}
