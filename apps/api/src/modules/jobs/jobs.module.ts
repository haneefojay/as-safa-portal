import { Module } from '@nestjs/common';
import { BulkReportCardsController, JobsController } from './jobs.controller';
import { JobsService } from './jobs.service';

/** Starting and polling background jobs (BE-5.2). Processors live in the worker. */
@Module({
  controllers: [BulkReportCardsController, JobsController],
  providers: [JobsService],
})
export class JobsModule {}
