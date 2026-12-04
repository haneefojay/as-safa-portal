import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Tokens' };

type Swatch = { token: string; use: string; text?: 'light' | 'dark' };

const groups: Array<{ title: string; swatches: Swatch[] }> = [
  {
    title: 'Brand (provisional sky blue, Q27)',
    swatches: [
      { token: 'brand-50', use: 'Selected rows, active nav fill' },
      { token: 'brand-100', use: 'Hover fills' },
      { token: 'brand-200', use: 'Notice borders' },
      { token: 'brand-500', use: 'Indicators and icons, never text', text: 'light' },
      { token: 'brand-600', use: 'Indicator hover', text: 'light' },
      { token: 'brand-700', use: 'Primary buttons, links, focus', text: 'light' },
      { token: 'brand-800', use: 'Primary hover', text: 'light' },
      { token: 'brand-900', use: 'Website headings, footer', text: 'light' },
    ],
  },
  {
    title: 'Neutrals',
    swatches: [
      { token: 'ink-900', use: 'Body text', text: 'light' },
      { token: 'ink-600', use: 'Secondary text', text: 'light' },
      { token: 'ink-400', use: 'Placeholder, disabled', text: 'light' },
      { token: 'line-strong', use: 'Control borders', text: 'light' },
      { token: 'line', use: 'Dividers, card borders' },
      { token: 'subtle', use: 'Table header, zebra' },
      { token: 'paper', use: 'Cards, dialogs' },
    ],
  },
  {
    title: 'Status',
    swatches: [
      { token: 'success-600', use: 'Saved, published', text: 'light' },
      { token: 'success-50', use: 'Success fill' },
      { token: 'warning-600', use: 'Incomplete, pending', text: 'light' },
      { token: 'warning-50', use: 'Warning fill' },
      { token: 'danger-600', use: 'Errors, destructive', text: 'light' },
      { token: 'danger-50', use: 'Error fill' },
    ],
  },
];

const typeScale = [
  {
    className: 'font-display text-display text-brand-900',
    name: 'display',
    sample: 'As-Safa Academy',
  },
  { className: 'text-h1', name: 'h1 28/34', sample: 'Students' },
  { className: 'text-h2', name: 'h2 20/28', sample: 'JSS2 A, First Term 2026/2027' },
  { className: 'text-h3', name: 'h3 16/24', sample: 'Basic Science' },
  { className: 'text-body', name: 'body 15/22', sample: 'Aisha Bello scored 78 in Basic Science.' },
  { className: 'text-small text-ink-600', name: 'small 13/18', sample: 'Saved 2 Dec 2026, 10:42' },
  { className: 'text-micro text-ink-600', name: 'micro 12/16', sample: 'Admission Number' },
];

const spacing = [1, 2, 3, 4, 6, 8, 12];
const radii = [
  { name: 'sm 4px', className: 'rounded-sm' },
  { name: 'md 8px', className: 'rounded-md' },
  { name: 'lg 14px', className: 'rounded-lg' },
];

export default function TokensPage() {
  return (
    <main id="main" className="mx-auto max-w-[var(--content-max)] px-4 py-8 lg:px-8">
      <h1 className="text-h1">Design tokens</h1>
      <p className="mt-1 max-w-prose text-body text-ink-600">
        Every value below comes from <code>src/styles/tokens.css</code>. Text pairs are checked
        against WCAG AA by <code>tokens.test.ts</code>.
      </p>

      {groups.map((group) => (
        <section key={group.title} className="mt-10" aria-labelledby={`g-${group.title}`}>
          <h2 id={`g-${group.title}`} className="text-h2">
            {group.title}
          </h2>
          <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
            {group.swatches.map((swatch) => (
              <li key={swatch.token} className="overflow-hidden rounded-md border border-line">
                <div
                  className={`flex h-16 items-end p-2 text-micro ${swatch.text === 'light' ? 'text-white' : 'text-ink-900'}`}
                  style={{ backgroundColor: `var(--${swatch.token})` }}
                >
                  Aa
                </div>
                <div className="p-2">
                  <p className="text-small font-semibold">{swatch.token}</p>
                  <p className="text-micro font-normal text-ink-600">{swatch.use}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section className="mt-10" aria-labelledby="type">
        <h2 id="type" className="text-h2">
          Type scale
        </h2>
        <p className="mt-1 text-small text-ink-600">
          Plus Jakarta Sans for all UI. Fraunces only for website headings and the report card
          title.
        </p>
        <dl className="mt-4 divide-y divide-line border-y border-line">
          {typeScale.map((row) => (
            <div
              key={row.name}
              className="grid gap-1 py-3 sm:grid-cols-[10rem_1fr] sm:items-baseline"
            >
              <dt className="text-small text-ink-600">{row.name}</dt>
              <dd className={row.className}>{row.sample}</dd>
            </div>
          ))}
        </dl>
        <table className="mt-6 text-body">
          <caption className="text-left text-small text-ink-600">
            Numbers use tabular figures
          </caption>
          <tbody>
            {['78', '100', '9', '61'].map((n) => (
              <tr key={n}>
                <td className="pr-6 text-right">{n}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="mt-10" aria-labelledby="space">
        <h2 id="space" className="text-h2">
          Spacing, radius, elevation
        </h2>
        <ul className="mt-4 space-y-2">
          {spacing.map((step) => (
            <li key={step} className="flex items-center gap-3">
              <span className="w-16 text-small text-ink-600">
                {step} = {step * 4}px
              </span>
              <span className="h-3 bg-brand-500" style={{ width: `${step * 4}px` }} />
            </li>
          ))}
        </ul>
        <div className="mt-6 flex flex-wrap gap-4">
          {radii.map((radius) => (
            <div
              key={radius.name}
              className={`flex h-20 w-28 items-center justify-center border border-line-strong text-small ${radius.className}`}
            >
              {radius.name}
            </div>
          ))}
          <div className="flex h-20 w-28 items-center justify-center rounded-md border border-line text-small shadow-1">
            shadow-1
          </div>
          <div className="flex h-20 w-28 items-center justify-center rounded-lg bg-paper text-small shadow-2">
            shadow-2
          </div>
        </div>
      </section>
    </main>
  );
}
