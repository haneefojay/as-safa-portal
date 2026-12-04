import { isApiError } from './api-client';
import { friendlyMessage } from './error-messages';

/**
 * Puts an API error on the form fields it names (ADR-0004 `details[].path`): 400 validation
 * errors and 409 `DUPLICATE_FIELD` ("This Admission Number is already used"). Returns the
 * message for the whole form when no field took it, or null when every detail landed on a field.
 *
 * `fields` lists the form's field names, so a detail about a field the form does not show (or a
 * nested path) falls back to the form-level message instead of disappearing.
 */
export function applyApiErrors<TField extends string>(
  error: unknown,
  fields: readonly TField[],
  setFieldError: (field: TField, message: string) => void,
): string | null {
  if (!isApiError(error) || error.details.length === 0) return friendlyMessage(error);

  const known = new Set<string>(fields);
  let placed = 0;
  for (const detail of error.details) {
    const field = detail.path[0];
    if (typeof field === 'string' && known.has(field)) {
      setFieldError(field as TField, detail.message);
      placed += 1;
    }
  }
  if (placed === error.details.length) return null;
  return friendlyMessage(error);
}
