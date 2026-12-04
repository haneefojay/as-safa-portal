/**
 * Lists get masked phones from the API (`+234803****567`, security doc). Show them in the same
 * local grouping as a full number (`0803 123 4567`): `0803 *** *567`. Anything else unchanged.
 */
export function formatMaskedPhone(masked: string): string {
  const match = /^\+234(\d{3})\*{4}(\d{3})$/.exec(masked);
  if (!match) return masked;
  const [, prefix, last] = match as unknown as [string, string, string];
  return `0${prefix} *** *${last}`;
}
