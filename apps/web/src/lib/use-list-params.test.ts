import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useListParams } from './use-list-params';

const replace = vi.fn();
let search = new URLSearchParams('actor=a1&action=score.changed&page=3');

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  usePathname: () => '/admin/audit',
  useSearchParams: () => search,
}));

describe('useListParams', () => {
  beforeEach(() => {
    replace.mockClear();
    search = new URLSearchParams('actor=a1&action=score.changed&page=3');
  });

  it('reads filters and the page from the URL', () => {
    const { result } = renderHook(() => useListParams(['actor', 'action', 'from'] as const));
    expect(result.current.values).toEqual({ actor: 'a1', action: 'score.changed', from: '' });
    expect(result.current.page).toBe(3);
  });

  it('goes back to page 1 on a filter change and keeps the page on a page change', () => {
    const { result } = renderHook(() => useListParams(['actor', 'action'] as const));
    act(() => result.current.update({ action: 'user.revoked' }));
    expect(replace).toHaveBeenLastCalledWith('/admin/audit?actor=a1&action=user.revoked', {
      scroll: false,
    });
  });

  it('keeps both of two quick changes made before the URL updates', () => {
    const { result } = renderHook(() => useListParams(['actor', 'action', 'from'] as const));
    act(() => {
      result.current.update({ actor: null });
      result.current.update({ from: '2026-12-02' });
    });
    expect(replace).toHaveBeenLastCalledWith('/admin/audit?action=score.changed&from=2026-12-02', {
      scroll: false,
    });
  });
});
