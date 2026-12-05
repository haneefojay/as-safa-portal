import { Module } from '@nestjs/common';
import { EnvService } from '../../config/env.service';
import { FakeSmsProvider } from './providers/fake-sms.provider';
import { SMS_PROVIDER, type SmsProvider } from './providers/sms-provider';
import { SmsSendService } from './sms-send.service';
import { SmsService } from './sms.service';

/** The provider chosen by env `SMS_PROVIDER` (the real one is added once Q12 is answered). */
export function createSmsProvider(name: string): SmsProvider {
  switch (name) {
    case 'fake':
      return new FakeSmsProvider();
    default:
      throw new Error(`Unknown SMS_PROVIDER: ${name}`);
  }
}

/** Outbox, sending and the provider, without controllers: used by the API and the worker. */
@Module({
  providers: [
    {
      provide: SMS_PROVIDER,
      inject: [EnvService],
      useFactory: (env: EnvService) => createSmsProvider(env.get('SMS_PROVIDER')),
    },
    SmsService,
    SmsSendService,
  ],
  exports: [SMS_PROVIDER, SmsService, SmsSendService],
})
export class SmsCoreModule {}
