import { Module } from '@nestjs/common';
import { BulkReportCardsController, ExportsController, JobsController } from './jobs.controller';
import { JobsService } from './jobs.service';

/** Starting and polling background jobs (BE-5.2, BE-9.3). Processors live in the worker. */
@Module({
  controllers: [BulkReportCardsController, ExportsController, JobsController],
  providers: [JobsService],
})
export class JobsModule {}
