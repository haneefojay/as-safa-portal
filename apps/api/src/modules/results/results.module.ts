import { Module } from '@nestjs/common';
import { CommentsController } from './comments.controller';
import { CommentsService } from './comments.service';
import { ScoreSheetsController } from './score-sheets.controller';
import { ScoreSheetsService } from './score-sheets.service';

/** BE-4: score sheets, comments, review, publishing. (ResultsLookup lives in AcademicModule.) */
@Module({
  controllers: [ScoreSheetsController, CommentsController],
  providers: [ScoreSheetsService, CommentsService],
})
export class ResultsModule {}
