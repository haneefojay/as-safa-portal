import { Module } from '@nestjs/common';
import { SmsCoreModule } from './sms-core.module';
import { SmsDeliveryController, SmsLogsController } from './sms.controllers';

/** BE-6.1 HTTP endpoints: SMS log, retry, balance and the delivery webhook. */
@Module({
  imports: [SmsCoreModule],
  controllers: [SmsLogsController, SmsDeliveryController],
})
export class SmsModule {}
