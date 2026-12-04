'use client';

import { Search, X } from 'lucide-react';
import * as React from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

type SearchInputProps = {
  /** The committed search (from the URL). */
  value: string;
  /** Called 300 ms after typing stops (FE-1.3), or at once on Enter or clear. */
  onSearch: (value: string) => void;
  /** Accessible name: "Search by name, Student ID or Admission Number". */
  label: string;
  /** Short visible hint; defaults to the label. */
  placeholder?: string;
  className?: string;
};

export const SEARCH_DEBOUNCE_MS = 300;

/** Search box for server-side list search: debounced, with a clear button. */
export function SearchInput({ value, onSearch, label, placeholder, className }: SearchInputProps) {
  const [text, setText] = React.useState(value);
  const [lastValue, setLastValue] = React.useState(value);
  // The last search this box sent: when it comes back as `value`, the box already shows it (and
  // may hold newer typing), so only other changes (back button, cleared filters) replace the text.
  const [sent, setSent] = React.useState(value);
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  if (value !== lastValue) {
    setLastValue(value);
    if (value !== sent) setText(value);
  }

  React.useEffect(() => () => clearTimeout(timer.current), []);

  function commit(next: string) {
    clearTimeout(timer.current);
    const trimmed = next.trim();
    if (trimmed === value) return;
    setSent(trimmed);
    onSearch(trimmed);
  }

  return (
    <div className={cn('relative', className)} role="search">
      <Search
        className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-ink-600"
        aria-hidden="true"
      />
      <Input
        type="search"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        aria-label={label}
        placeholder={placeholder ?? label}
        className="pr-12 pl-11 [&::-webkit-search-cancel-button]:hidden"
        value={text}
        onChange={(event) => {
          const next = event.target.value;
          setText(next);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => commit(next), SEARCH_DEBOUNCE_MS);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commit(text);
          }
        }}
      />
      {text ? (
        <button
          type="button"
          onClick={() => {
            setText('');
            commit('');
          }}
          className="absolute top-0 right-0 inline-flex size-12 items-center justify-center rounded-r-md text-ink-600 hover:text-ink-900"
        >
          <X className="size-5" aria-hidden="true" />
          <span className="sr-only">Clear search</span>
        </button>
      ) : null}
    </div>
  );
}
