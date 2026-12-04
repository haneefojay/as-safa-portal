import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { classReviewSchema, resultsOverviewSchema } from '@asafa/shared';
import { Roles } from '../../common/decorators/auth.decorators';
import { ReviewService } from './review.service';

class ResultsOverviewDto extends createZodDto(resultsOverviewSchema) {}
class ClassReviewDto extends createZodDto(classReviewSchema) {}

const uuid = new ParseUUIDPipe({ version: '4' });

@ApiTags('results')
@Roles('ADMIN', 'SUPER_ADMIN')
@Controller()
export class ReviewController {
  constructor(private readonly review: ReviewService) {}

  @Get('terms/:termId/results-overview')
  @ApiOperation({ summary: 'Every class: % scores and comments complete, status, readyToPublish' })
  @ZodResponse({ type: ResultsOverviewDto })
  overview(@Param('termId', uuid) termId: string): Promise<ResultsOverviewDto> {
    return this.review.overview(termId);
  }

  @Get('classes/:classId/terms/:termId/review')
  @ApiOperation({
    summary: 'Per subject: teacher, entered/total, missing; per student: missing items',
  })
  @ZodResponse({ type: ClassReviewDto })
  classReview(
    @Param('classId', uuid) classId: string,
    @Param('termId', uuid) termId: string,
  ): Promise<ClassReviewDto> {
    return this.review.classReview(classId, termId);
  }
}
