import { Module } from '@nestjs/common';
import { AppConfigModule } from '../config/config.module';
import { LoggingModule } from '../infra/logging/logging.module';
import { IdempotencyModule } from '../infra/idempotency/idempotency.service';
import { PrismaModule } from '../infra/prisma/prisma.module';
import { QueueModule } from '../infra/queue/queue.module';
import { RedisModule } from '../infra/redis/redis.module';
import { HeartbeatService } from './heartbeat.service';
import { MaintenanceProcessor } from './maintenance.processor';

/** BullMQ processors are registered here as feature phases add them (sms, pdf, exports, maintenance). */
@Module({
  imports: [
    AppConfigModule,
    LoggingModule,
    PrismaModule,
    RedisModule,
    QueueModule,
    IdempotencyModule,
  ],
  providers: [HeartbeatService, MaintenanceProcessor],
})
export class WorkerModule {}
