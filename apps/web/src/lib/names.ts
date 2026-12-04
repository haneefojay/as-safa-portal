/**
 * People's names (design system, content style): lists show `Bello, Aisha` so they sort by
 * surname; everywhere else `Aisha Bello`.
 */
type PersonName = { firstName: string; middleName?: string | null; lastName: string };

/** `Bello, Aisha` (middle name left out to keep lists scannable). */
export function listName({ firstName, lastName }: PersonName): string {
  return `${lastName}, ${firstName}`;
}

/** `Aisha Zainab Bello`. */
export function fullName({ firstName, middleName, lastName }: PersonName): string {
  return [firstName, middleName, lastName].filter(Boolean).join(' ');
}
