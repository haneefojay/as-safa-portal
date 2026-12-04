'use client';

import { formatPhoneForDisplay, normaliseNigerianPhone } from '@asafa/shared';
import * as React from 'react';
import { controlClasses } from '@/components/ui/input';
import { cn } from '@/lib/utils';

type PhoneInputProps = Omit<
  React.ComponentProps<'input'>,
  'value' | 'defaultValue' | 'onChange' | 'type'
> & {
  /** Stored value: E.164 (`+2348031234567`) or an empty string. */
  value: string;
  /**
   * Called with E.164 when the typed number is a valid Nigerian mobile number, otherwise with
   * `null` (and the raw text, so the form can show "Enter a valid phone number").
   */
  onValueChange: (e164: string | null, raw: string) => void;
};

/**
 * Nigerian mobile number: accepts 0803…, 803…, 234803… and +234…, shows `0803 123 4567`, and
 * hands the form E.164 through the shared helpers in @asafa/shared. No `+234` prefix box: next to
 * a local `0803…` number it reads as a contradiction (design round 1 note).
 */
export function PhoneInput({ value, onValueChange, className, onBlur, ...props }: PhoneInputProps) {
  const [text, setText] = React.useState(() => (value ? formatPhoneForDisplay(value) : ''));
  const [lastValue, setLastValue] = React.useState(value);

  // Follow outside changes (form reset, loaded data) without an effect.
  if (value !== lastValue) {
    setLastValue(value);
    if (value !== normaliseNigerianPhone(text)) setText(value ? formatPhoneForDisplay(value) : '');
  }

  function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    const raw = event.target.value;
    setText(raw);
    const e164 = normaliseNigerianPhone(raw);
    setLastValue(e164 ?? '');
    onValueChange(e164, raw);
  }

  function handleBlur(event: React.FocusEvent<HTMLInputElement>) {
    const e164 = normaliseNigerianPhone(text);
    if (e164) setText(formatPhoneForDisplay(e164));
    onBlur?.(event);
  }

  return (
    <input
      type="tel"
      inputMode="tel"
      autoComplete="tel-national"
      placeholder="0803 123 4567"
      className={cn(controlClasses, 'h-12 px-3.5 tabular-nums', className)}
      value={text}
      onChange={handleChange}
      onBlur={handleBlur}
      {...props}
    />
  );
}
