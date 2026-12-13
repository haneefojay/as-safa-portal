import { Module } from '@nestjs/common';
import { ParentLinksModule } from '../parent-links/parent-links.module';
import { ReportCardsModule } from '../report-cards/report-cards.module';
import { SmsCoreModule } from '../sms/sms-core.module';
import { PublicationController } from './publication.controller';
import { PublishSmsService } from './publish-sms.service';
import { PublishService } from './publish.service';
import { ReviewController } from './review.controller';
import { ReviewService } from './review.service';
import { CommentsController } from './comments.controller';
import { CommentsService } from './comments.service';
import { ConductController } from './conduct.controller';
import { ConductService } from './conduct.service';
import { ScoreSheetsController } from './score-sheets.controller';
import { ScoreSheetsService } from './score-sheets.service';

/**
 * BE-4: score sheets, comments, conduct and attendance, review, publishing; BE-6.3: publishing texts parents.
 * (ResultsLookup lives in AcademicModule.)
 */
@Module({
  imports: [ReportCardsModule, ParentLinksModule, SmsCoreModule],
  controllers: [
    ScoreSheetsController,
    CommentsController,
    ConductController,
    ReviewController,
    PublicationController,
  ],
  providers: [
    ScoreSheetsService,
    CommentsService,
    ConductService,
    ReviewService,
    PublishService,
    PublishSmsService,
  ],
})
export class ResultsModule {}
