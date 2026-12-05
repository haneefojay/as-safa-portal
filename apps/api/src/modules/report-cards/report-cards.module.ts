import { Module } from '@nestjs/common';
import { BroadsheetController } from './broadsheet.controller';
import { BroadsheetService } from './broadsheet.service';
import { ReportCardPdfService } from './report-card-pdf.service';
import { ReportCardService } from './report-card.service';
import { ReportCardsController } from './report-cards.controller';
import { StudentResultsService } from './student-results.service';

/**
 * Report card view models (BE-4.4), students' published results (BE-4.6), report card PDFs
 * (BE-5.1) and the broadsheet (BE-5.3).
 */
@Module({
  controllers: [ReportCardsController, BroadsheetController],
  providers: [ReportCardService, StudentResultsService, ReportCardPdfService, BroadsheetService],
  exports: [ReportCardService, StudentResultsService, ReportCardPdfService],
})
export class ReportCardsModule {}
