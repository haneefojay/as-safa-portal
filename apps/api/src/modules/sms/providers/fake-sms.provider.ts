import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { z } from 'zod';
import { maskPhone } from '@asafa/shared';
import {
  type SmsDeliveryReport,
  type SmsProvider,
  type SmsSendResult,
  SmsSendError,
} from './sms-provider';

export interface FakeSms {
  to: string;
  message: string;
  ref: string;
  providerMessageId: string;
  at: Date;
}

const deliveryBodySchema = z.object({
  reports: z
    .array(
      z.object({
        providerMessageId: z.string().min(1).max(200),
        status: z.enum(['DELIVERED', 'UNDELIVERABLE']),
        error: z.string().max(200).optional(),
      }),
    )
    .max(1000),
});

/**
 * Development and test provider (ADR-0013): keeps sent messages in memory (the tests read
 * `inbox`) and logs one masked line per message, never the text (it can hold a parent token).
 * Tests can make the next sends fail.
 */
export class FakeSmsProvider implements SmsProvider {
  readonly name = 'fake';
  readonly inbox: FakeSms[] = [];
  private readonly logger = new Logger(FakeSmsProvider.name);
  private failures: { remaining: number; permanent: boolean } = { remaining: 0, permanent: false };

  /** The next `times` sends throw: temporary (retried) or permanent (UNDELIVERABLE). */
  failNext(times: number, permanent = false): void {
    this.failures = { remaining: times, permanent };
  }

  reset(): void {
    this.inbox.length = 0;
    this.failures = { remaining: 0, permanent: false };
  }

  send(to: string, message: string, ref: string): Promise<SmsSendResult> {
    if (this.failures.remaining > 0) {
      this.failures.remaining -= 1;
      return Promise.reject(
        this.failures.permanent
          ? new SmsSendError('Number rejected by the network (fake)', true)
          : new SmsSendError('Provider temporarily unavailable (fake)', false),
      );
    }
    const providerMessageId = `fake-${randomUUID()}`;
    this.inbox.push({ to, message, ref, providerMessageId, at: new Date() });
    this.logger.log({ to: maskPhone(to), ref, chars: message.length }, 'Fake SMS sent');
    return Promise.resolve({ providerMessageId });
  }

  /** `{ reports: [{ providerMessageId, status, error? }] }` */
  parseDeliveryReport(body: unknown): SmsDeliveryReport[] {
    return deliveryBodySchema.parse(body).reports;
  }
}
