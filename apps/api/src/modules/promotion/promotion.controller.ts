import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import {
  markAllPromotedRequestSchema,
  promotionClassQuerySchema,
  promotionClassSchema,
  promotionSummarySchema,
  rolloverPreviewQuerySchema,
  rolloverPreviewSchema,
  rolloverRequestSchema,
  rolloverResultSchema,
  savePromotionDecisionsRequestSchema,
  savePromotionDecisionsResponseSchema,
} from '@asafa/shared';
import { type AuthContext, CurrentUser, Roles } from '../../common/decorators/auth.decorators';
import { PromotionService } from './promotion.service';
import { RolloverService } from './rollover.service';

class PromotionClassQueryDto extends createZodDto(promotionClassQuerySchema) {}
class PromotionClassDto extends createZodDto(promotionClassSchema) {}
class PromotionSummaryDto extends createZodDto(promotionSummarySchema) {}
class SaveDecisionsDto extends createZodDto(savePromotionDecisionsRequestSchema) {}
class SaveDecisionsResponseDto extends createZodDto(savePromotionDecisionsResponseSchema) {}
class MarkAllDto extends createZodDto(markAllPromotedRequestSchema) {}
class RolloverPreviewQueryDto extends createZodDto(rolloverPreviewQuerySchema) {}
class RolloverPreviewDto extends createZodDto(rolloverPreviewSchema) {}
class RolloverRequestDto extends createZodDto(rolloverRequestSchema) {}
class RolloverResultDto extends createZodDto(rolloverResultSchema) {}

const uuid = new ParseUUIDPipe({ version: '4' });
const IDEMPOTENCY_HEADER = {
  name: 'Idempotency-Key',
  required: true,
  description: 'A UUID; reuse it on retry',
};

/** BE-7: promotion decisions and the session rollover (brief §5.9). Admins only. */
@ApiTags('promotion')
@Roles('ADMIN', 'SUPER_ADMIN')
@Controller('sessions')
export class PromotionController {
  constructor(
    private readonly promotion: PromotionService,
    private readonly rollover: RolloverService,
  ) {}

  @Get(':sessionId/promotion/summary')
  @ApiOperation({ summary: 'Decided and total students per class' })
  @ZodResponse({ type: PromotionSummaryDto })
  summary(@Param('sessionId', uuid) sessionId: string): Promise<PromotionSummaryDto> {
    return this.promotion.summary(sessionId);
  }

  @Get(':sessionId/promotion')
  @ApiOperation({
    summary:
      'Students of a class with their decision, a suggested next class and the third term average (reference only)',
  })
  @ZodResponse({ type: PromotionClassDto })
  getClass(
    @Param('sessionId', uuid) sessionId: string,
    @Query() query: PromotionClassQueryDto,
  ): Promise<PromotionClassDto> {
    return this.promotion.getClass(sessionId, query.classId);
  }

  @Put(':sessionId/promotion')
  @ApiOperation({ summary: 'Record decisions (bulk upsert); applied decisions cannot change' })
  @ZodResponse({ type: SaveDecisionsResponseDto })
  save(
    @CurrentUser() user: AuthContext,
    @Param('sessionId', uuid) sessionId: string,
    @Body() body: SaveDecisionsDto,
  ): Promise<SaveDecisionsResponseDto> {
    return this.promotion.save(user, sessionId, body);
  }

  @Post(':sessionId/promotion/mark-all')
  @HttpCode(200)
  @ApiOperation({ summary: 'Mark every undecided or unapplied student of a class as promoted' })
  @ZodResponse({ type: PromotionClassDto })
  markAll(
    @CurrentUser() user: AuthContext,
    @Param('sessionId', uuid) sessionId: string,
    @Body() body: MarkAllDto,
  ): Promise<PromotionClassDto> {
    return this.promotion.markAll(user, sessionId, body);
  }

  @Get(':fromId/rollover/preview')
  @ApiOperation({ summary: 'What the rollover would do, and what blocks it' })
  @ZodResponse({ type: RolloverPreviewDto })
  preview(
    @Param('fromId', uuid) fromId: string,
    @Query() query: RolloverPreviewQueryDto,
  ): Promise<RolloverPreviewDto> {
    return this.rollover.preview(fromId, query.toSessionId);
  }

  @Post(':fromId/rollover')
  @HttpCode(200)
  @ApiHeader(IDEMPOTENCY_HEADER)
  @ApiOperation({ summary: 'Apply every decision to the next session (safe to re-run)' })
  @ZodResponse({ type: RolloverResultDto })
  apply(
    @CurrentUser() user: AuthContext,
    @Param('fromId', uuid) fromId: string,
    @Body() body: RolloverRequestDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ): Promise<RolloverResultDto> {
    return this.rollover.apply(user, fromId, body, idempotencyKey);
  }
}
