import { Module } from '@nestjs/common';
import { PromotionController } from './promotion.controller';
import { PromotionService } from './promotion.service';
import { RolloverService } from './rollover.service';

@Module({
  controllers: [PromotionController],
  providers: [PromotionService, RolloverService],
})
export class PromotionModule {}
