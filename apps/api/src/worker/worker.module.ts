import { Module } from '@nestjs/common';
import { AppConfigModule } from '../config/config.module';
import { LoggingModule } from '../infra/logging/logging.module';
import { StorageModule } from '../infra/file-storage/file-storage.service';
import { IdempotencyModule } from '../infra/idempotency/idempotency.service';
import { PrismaModule } from '../infra/prisma/prisma.module';
import { QueueModule } from '../infra/queue/queue.module';
import { RedisModule } from '../infra/redis/redis.module';
import { AuditService } from '../modules/audit/audit.service';
import { ReportCardService } from '../modules/report-cards/report-card.service';
import { GradeBandsService } from '../modules/settings/grade-bands.service';
import { SettingsService } from '../modules/settings/settings.service';
import { SignaturesService } from '../modules/signatures/signatures.service';
import { SmsCoreModule } from '../modules/sms/sms-core.module';
import { ExportsProcessor } from './exports.processor';
import { HeartbeatService } from './heartbeat.service';
import { MaintenanceProcessor } from './maintenance.processor';
import { PdfProcessor } from './pdf.processor';
import { SmsProcessor } from './sms.processor';

/** BullMQ processors are registered here as feature phases add them (sms, pdf, exports, maintenance). */
@Module({
  imports: [
    AppConfigModule,
    LoggingModule,
    PrismaModule,
    RedisModule,
    QueueModule,
    IdempotencyModule,
    StorageModule,
    SmsCoreModule,
  ],
  providers: [
    HeartbeatService,
    ExportsProcessor,
    MaintenanceProcessor,
    PdfProcessor,
    SmsProcessor,
    // Report card building (no controllers in the worker).
    ReportCardService,
    SettingsService,
    GradeBandsService,
    SignaturesService,
    AuditService,
  ],
})
export class WorkerModule {}
