import { MAX_PAGE_SIZE, type Paginated } from '@asafa/shared';
import { apiClient } from './api-client';

/**
 * Every page of a paginated list, for pickers that must offer everything (teachers, subjects,
 * classes). Sizes are small (Q6: up to 100 teachers), so this is one or two requests.
 */
export async function fetchAll<T>(
  path: string,
  query: Record<string, string | number | boolean | null | undefined> = {},
  signal?: AbortSignal,
): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; ; page += 1) {
    const result = await apiClient.get<Paginated<T>>(path, {
      signal,
      query: { ...query, page, pageSize: MAX_PAGE_SIZE },
    });
    items.push(...result.items);
    if (items.length >= result.total || result.items.length === 0) return items;
  }
}
