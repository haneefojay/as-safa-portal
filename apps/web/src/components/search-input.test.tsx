import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SEARCH_DEBOUNCE_MS, SearchInput } from './search-input';

/** Mirrors a page that keeps the search in the URL: onSearch updates `value`. */
function Harness({ onSearch }: { onSearch: (value: string) => void }) {
  const [value, setValue] = React.useState('');
  return (
    <>
      <SearchInput
        label="Search students"
        value={value}
        onSearch={(next) => {
          onSearch(next);
          setValue(next);
        }}
      />
      <button type="button" onClick={() => setValue('')}>
        Clear filters
      </button>
    </>
  );
}

describe('SearchInput', () => {
  afterEach(() => vi.useRealTimers());

  it('searches once, 300 ms after typing stops', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const onSearch = vi.fn();
    render(<Harness onSearch={onSearch} />);
    await userEvent.type(screen.getByLabelText('Search students'), 'bello');
    expect(onSearch).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
    });
    expect(onSearch).toHaveBeenCalledExactlyOnceWith('bello');
  });

  it('keeps typing that happened after a search was sent', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const onSearch = vi.fn();
    render(<Harness onSearch={onSearch} />);
    const box = screen.getByLabelText('Search students');
    await userEvent.type(box, 'bel');
    act(() => {
      vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
    });
    await userEvent.type(box, 'lo');
    expect(box).toHaveValue('bello');
  });

  it('follows an outside reset', async () => {
    render(<Harness onSearch={vi.fn()} />);
    const box = screen.getByLabelText('Search students');
    await userEvent.type(box, 'bello{Enter}');
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(box).toHaveValue('');
  });
});
