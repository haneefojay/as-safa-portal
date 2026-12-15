import { formatPhoneForDisplay } from '@asafa/shared';
import { cn } from '@/lib/utils';

/** `+2348058836405` → `tel:+2348058836405`, shown as `0805 883 6405`. */
export function PhoneLink({ phone, className }: { phone: string; className?: string }) {
  return (
    <a href={`tel:${phone}`} className={cn('tabular-nums underline', className)}>
      {formatPhoneForDisplay(phone)}
    </a>
  );
}

/** Opens a WhatsApp chat with the school (wa.me takes the number without the plus). */
export function WhatsAppLink({ phone, className }: { phone: string; className?: string }) {
  return (
    <a
      href={`https://wa.me/${phone.replace(/^\+/, '')}`}
      className={cn('tabular-nums underline', className)}
      rel="noopener noreferrer"
    >
      {formatPhoneForDisplay(phone)}
      <span className="sr-only"> on WhatsApp</span>
    </a>
  );
}
