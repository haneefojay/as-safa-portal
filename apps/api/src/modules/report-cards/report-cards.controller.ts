import { Controller, Get, Param, ParseUUIDPipe, Res, StreamableFile } from '@nestjs/common';
import { type Response } from 'express';
import { ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { reportCardSchema } from '@asafa/shared';
import { type AuthContext, CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { fileResponse, PDF_CONTENT_TYPE } from '../../common/http/file-response';
import { PolicyService } from '../auth/policy.service';
import { ReportCardPdfService } from './report-card-pdf.service';
import { ReportCardService } from './report-card.service';

class ReportCardDto extends createZodDto(reportCardSchema) {}

@ApiTags('report-cards')
@Controller('report-cards')
export class ReportCardsController {
  constructor(
    private readonly reportCards: ReportCardService,
    private readonly policy: PolicyService,
    private readonly pdfs: ReportCardPdfService,
  ) {}

  /** Admins: any status (live when unpublished). Students: their own, published only (else 404). */
  @Roles('ADMIN', 'SUPER_ADMIN', 'STUDENT')
  @Get(':enrollmentId/:termId')
  @ApiOperation({ summary: 'Report card view model (live if unpublished, snapshot if published)' })
  @ZodResponse({ type: ReportCardDto })
  async get(
    @CurrentUser() user: AuthContext,
    @Param('enrollmentId', new ParseUUIDPipe({ version: '4' })) enrollmentId: string,
    @Param('termId', new ParseUUIDPipe({ version: '4' })) termId: string,
  ): Promise<ReportCardDto> {
    await this.policy.assertCanViewStudentResults(user, { enrollmentId, termId });
    return this.reportCards.viewModel(enrollmentId, termId);
  }

  /** BE-5.1: Admins only (students use `/me/results/:termId/pdf`). Drafts are watermarked. */
  @Roles('ADMIN', 'SUPER_ADMIN')
  @Get(':enrollmentId/:termId/pdf')
  @ApiOperation({ summary: 'Report card PDF (any status; "DRAFT" watermark when unpublished)' })
  @ApiProduces(PDF_CONTENT_TYPE)
  async pdf(
    @Param('enrollmentId', new ParseUUIDPipe({ version: '4' })) enrollmentId: string,
    @Param('termId', new ParseUUIDPipe({ version: '4' })) termId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const pdf = await this.pdfs.forAdmin(enrollmentId, termId);
    return fileResponse(res, { type: PDF_CONTENT_TYPE, ...pdf, disposition: 'inline' });
  }
}
