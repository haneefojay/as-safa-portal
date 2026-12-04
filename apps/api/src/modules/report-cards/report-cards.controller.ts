import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { reportCardSchema } from '@asafa/shared';
import { type AuthContext, CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { PolicyService } from '../auth/policy.service';
import { ReportCardService } from './report-card.service';

class ReportCardDto extends createZodDto(reportCardSchema) {}

@ApiTags('report-cards')
@Controller('report-cards')
export class ReportCardsController {
  constructor(
    private readonly reportCards: ReportCardService,
    private readonly policy: PolicyService,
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
    return this.reportCards.buildViewModel(enrollmentId, termId);
  }
}
