import { Module } from '@nestjs/common';
import { AppConfigModule } from '../config/config.module';
import { LoggingModule } from '../infra/logging/logging.module';
import { PrismaModule } from '../infra/prisma/prisma.module';
import { QueueModule } from '../infra/queue/queue.module';
import { RedisModule } from '../infra/redis/redis.module';
import { HeartbeatService } from './heartbeat.service';

/** BullMQ processors are registered here as feature phases add them (sms, pdf, exports, maintenance). */
@Module({
  imports: [AppConfigModule, LoggingModule, PrismaModule, RedisModule, QueueModule],
  providers: [HeartbeatService],
})
export class WorkerModule {}
