import type * as React from 'react';

/** A label/value list for a profile card ("Admission Number: ASA/2026/001"). */
export function Facts({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map(([label, value]) => (
        <div key={label} className="grid gap-0.5">
          <dt className="text-small text-ink-600">{label}</dt>
          <dd className="text-body break-words text-ink-900">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
