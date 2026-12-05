import { Module } from '@nestjs/common';
import { ReportCardPdfService } from './report-card-pdf.service';
import { ReportCardService } from './report-card.service';
import { ReportCardsController } from './report-cards.controller';
import { StudentResultsService } from './student-results.service';

/** Report card view models (BE-4.4), students' published results (BE-4.6) and PDFs (BE-5). */
@Module({
  controllers: [ReportCardsController],
  providers: [ReportCardService, StudentResultsService, ReportCardPdfService],
  exports: [ReportCardService, StudentResultsService, ReportCardPdfService],
})
export class ReportCardsModule {}
