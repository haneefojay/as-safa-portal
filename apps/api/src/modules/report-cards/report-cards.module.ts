import { Module } from '@nestjs/common';
import { ReportCardService } from './report-card.service';
import { ReportCardsController } from './report-cards.controller';
import { StudentResultsService } from './student-results.service';

/** Report card view models (BE-4.4) and students' published results (BE-4.6); PDFs arrive in BE-5. */
@Module({
  controllers: [ReportCardsController],
  providers: [ReportCardService, StudentResultsService],
  exports: [ReportCardService, StudentResultsService],
})
export class ReportCardsModule {}
