import { Module } from '@nestjs/common';
import { ReportCardsModule } from '../report-cards/report-cards.module';
import { ReviewController } from './review.controller';
import { ReviewService } from './review.service';
import { CommentsController } from './comments.controller';
import { CommentsService } from './comments.service';
import { ScoreSheetsController } from './score-sheets.controller';
import { ScoreSheetsService } from './score-sheets.service';

/** BE-4: score sheets, comments, review, publishing. (ResultsLookup lives in AcademicModule.) */
@Module({
  imports: [ReportCardsModule],
  controllers: [ScoreSheetsController, CommentsController, ReviewController],
  providers: [ScoreSheetsService, CommentsService, ReviewService],
})
export class ResultsModule {}
