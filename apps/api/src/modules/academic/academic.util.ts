import { type AuthContext } from '../../common/http/auth-context';
import { type AuditActor } from '../audit/audit.service';

/** `date` columns come back as UTC midnight. */
export const toDateString = (date: Date): string => date.toISOString().slice(0, 10);
export const toDateStringOrNull = (date: Date | null): string | null =>
  date ? toDateString(date) : null;
export const fromDateString = (value: string): Date => new Date(`${value}T00:00:00Z`);
export const fromDateStringOrNull = (value: string | null): Date | null =>
  value === null ? null : fromDateString(value);

export const actorOf = (auth: AuthContext): AuditActor => ({
  userId: auth.userId,
  role: auth.role,
});

export const personName = (row: { firstName: string; lastName: string }): string =>
  `${row.firstName} ${row.lastName}`;

/** Prisma unique-constraint violation (P2002), duck-typed like the exception filter. */
export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002'
  );
}
