import type { ImportBatch, ImportBatchDetail, ImportRowStatus } from '@asafa/shared';
import { DEFAULT_PAGE_SIZE } from '@asafa/shared';
import { apiClient } from '@/lib/api-client';

/** `['import', id]` is the batch summary; its rows pages sit under it, so one invalidate covers both. */
export const importKey = (id: string) => ['import', id] as const;

export const importRowsKey = (id: string, status: ImportRowStatus | null, page: number) =>
  [...importKey(id), 'rows', status ?? 'all', page] as const;

export function withoutRows({ rows: _rows, ...batch }: ImportBatchDetail): ImportBatch {
  return batch;
}

export async function fetchImport(id: string, signal?: AbortSignal): Promise<ImportBatch> {
  const detail = await apiClient.get<ImportBatchDetail>(`/imports/${id}`, {
    signal,
    query: { pageSize: 1 },
  });
  return withoutRows(detail);
}

export function fetchImportRows(
  id: string,
  status: ImportRowStatus | null,
  page: number,
  signal?: AbortSignal,
): Promise<ImportBatchDetail> {
  return apiClient.get<ImportBatchDetail>(`/imports/${id}`, {
    signal,
    query: { status, page, pageSize: DEFAULT_PAGE_SIZE },
  });
}
