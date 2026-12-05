import { Module } from '@nestjs/common';
import { ReportCardsModule } from '../report-cards/report-cards.module';
import { SmsCoreModule } from '../sms/sms-core.module';
import { ParentLinkService } from './parent-link.service';
import { ParentLinksController, ParentResultsController } from './parent-links.controllers';
import { PublicRateLimiter } from './public-rate-limit.service';

/** Parent results links (BE-6.2, ADR-0014). Publishing (BE-6.3) rotates links through it. */
@Module({
  imports: [SmsCoreModule, ReportCardsModule],
  controllers: [ParentResultsController, ParentLinksController],
  providers: [ParentLinkService, PublicRateLimiter],
  exports: [ParentLinkService],
})
export class ParentLinksModule {}
