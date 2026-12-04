import { Body, Controller, Get, Put, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  saveScoreSheetRequestSchema,
  saveScoreSheetResponseSchema,
  scoreSheetQuerySchema,
  scoreSheetSchema,
} from '@asafa/shared';
import { type AuthContext, CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { ScoreSheetsService } from './score-sheets.service';

class ScoreSheetQueryDto extends createZodDto(scoreSheetQuerySchema) {}
class ScoreSheetDto extends createZodDto(scoreSheetSchema) {}
class SaveScoreSheetDto extends createZodDto(saveScoreSheetRequestSchema) {}
class SaveScoreSheetResponseDto extends createZodDto(saveScoreSheetResponseSchema) {}

@ApiTags('results')
@Controller('score-sheets')
export class ScoreSheetsController {
  constructor(private readonly sheets: ScoreSheetsService) {}

  /** Teachers: own assignments only (else 404). Admins: any sheet, read only. */
  @Roles('TEACHER', 'ADMIN', 'SUPER_ADMIN')
  @Get()
  @ApiOperation({ summary: 'A score sheet: students offering the subject, scores, lock state' })
  @ZodResponse({ type: ScoreSheetDto })
  get(
    @CurrentUser() user: AuthContext,
    @Query() query: ScoreSheetQueryDto,
  ): Promise<ScoreSheetDto> {
    return this.sheets.get(user, query);
  }

  /** Teachers only: Admins cannot enter scores (brief §4). */
  @Roles('TEACHER')
  @Put()
  @ApiOperation({
    summary: 'Save changed rows (404 out of scope, 423 locked, 409 STALE_ROW, 400 with row path)',
  })
  @ZodResponse({ type: SaveScoreSheetResponseDto })
  save(
    @CurrentUser() user: AuthContext,
    @Body() body: SaveScoreSheetDto,
  ): Promise<SaveScoreSheetResponseDto> {
    return this.sheets.save(user, body);
  }
}
