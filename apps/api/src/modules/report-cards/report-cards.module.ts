import { Module } from '@nestjs/common';
import { ReportCardService } from './report-card.service';
import { ReportCardsController } from './report-cards.controller';

/** Report card view models (BE-4.4); PDFs arrive in BE-5. */
@Module({
  controllers: [ReportCardsController],
  providers: [ReportCardService],
  exports: [ReportCardService],
})
export class ReportCardsModule {}
