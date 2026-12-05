/**
 * SMS provider adapter (ADR-0013). One implementation per provider, chosen by env
 * `SMS_PROVIDER`. Only the Fake exists until the school's account does (Q12).
 */
export interface SmsSendResult {
  /** The provider's id for the message, used to match delivery reports. */
  providerMessageId: string | null;
}

export interface SmsDeliveryReport {
  providerMessageId: string;
  status: 'DELIVERED' | 'UNDELIVERABLE';
  /** Short reason for UNDELIVERABLE, in the provider's words (no phone number). */
  error?: string;
}

export interface SmsProviderBalance {
  amount: number;
  unit: string;
}

export interface SmsProvider {
  /** As used in env `SMS_PROVIDER` and the delivery webhook path. */
  readonly name: string;
  /**
   * Send one message. `ref` is the SmsLog id: providers that accept a client reference use it
   * to drop a repeat. Throws `SmsSendError`; anything else counts as temporary.
   */
  send(to: string, message: string, ref: string): Promise<SmsSendResult>;
  /** Parse a delivery report webhook body; throws on a body it cannot read. */
  parseDeliveryReport?(body: unknown): SmsDeliveryReport[];
  getBalance?(): Promise<SmsProviderBalance | null>;
}

/**
 * A send failure. `permanent` (invalid number, blocked, rejected content) → UNDELIVERABLE with
 * no retry; otherwise the job is retried and ends FAILED after the last attempt. The message is
 * stored as `SmsLog.lastError`: never put the phone number in it.
 */
export class SmsSendError extends Error {
  constructor(
    message: string,
    readonly permanent: boolean,
  ) {
    super(message);
    this.name = 'SmsSendError';
  }
}

/** DI token for the configured provider. */
export const SMS_PROVIDER = Symbol('SMS_PROVIDER');
