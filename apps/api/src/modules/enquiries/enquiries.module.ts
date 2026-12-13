import { Module } from '@nestjs/common';
import { PublicRateLimiter } from '../parent-links/public-rate-limit.service';
import { EnquiriesController, PublicEnquiriesController } from './enquiries.controllers';
import { EnquiriesService } from './enquiries.service';

/** Admissions enquiries from the website (BE-8.2). */
@Module({
  controllers: [PublicEnquiriesController, EnquiriesController],
  providers: [EnquiriesService, PublicRateLimiter],
})
export class EnquiriesModule {}
