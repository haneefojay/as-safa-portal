import { Module } from '@nestjs/common';
import { ScoreSheetsController } from './score-sheets.controller';
import { ScoreSheetsService } from './score-sheets.service';

/** BE-4: score sheets, comments, review, publishing. (ResultsLookup lives in AcademicModule.) */
@Module({
  controllers: [ScoreSheetsController],
  providers: [ScoreSheetsService],
})
export class ResultsModule {}
