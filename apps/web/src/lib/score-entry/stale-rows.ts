import type { ApiError } from '@/lib/api-client';

/**
 * Row indexes (positions in the request's `rows`) named by a 409 `STALE_ROW`: each detail's
 * path is `["rows", index]` (BE-4.2, BE-4.3).
 */
export function staleIndexes(error: ApiError): number[] {
  return error.details.flatMap((detail) => {
    const [field, index] = detail.path;
    return field === 'rows' && typeof index === 'number' ? [index] : [];
  });
}
