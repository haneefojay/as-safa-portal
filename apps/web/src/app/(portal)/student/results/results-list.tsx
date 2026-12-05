import type { MyResults } from '@asafa/shared';
import { ChevronRight, ClipboardList } from 'lucide-react';
import Link from 'next/link';
import { EmptyState } from '@/components/empty-state';
import { formatTimestampDate } from '@/lib/dates';

type Item = MyResults['items'][number];

/** Published terms grouped by session, keeping the API's order (newest first). */
export function groupBySession(items: Item[]): { sessionName: string; items: Item[] }[] {
  const groups: { sessionName: string; items: Item[] }[] = [];
  for (const item of items) {
    const group = groups.find((g) => g.sessionName === item.sessionName);
    if (group) group.items.push(item);
    else groups.push({ sessionName: item.sessionName, items: [item] });
  }
  return groups;
}

/**
 * FE-5.2: the student's published report cards, one link per term, grouped by session. Used on
 * `/student/results` and on the student home. A server component: no client JavaScript.
 */
export function ResultsList({
  items,
  headingLevel = 'h2',
}: {
  items: Item[];
  /** Session headings: `h2` under the page title, `h3` inside the home's "My results". */
  headingLevel?: 'h2' | 'h3';
}) {
  const Heading = headingLevel;
  if (items.length === 0) {
    return (
      <EmptyState
        icon={<ClipboardList />}
        title="No results yet."
        description="Your report cards appear here when the school publishes them."
      />
    );
  }

  return (
    <div className="grid gap-6">
      {groupBySession(items).map((group) => {
        const headingId = `session-${group.sessionName.replace(/\W/g, '-')}`;
        return (
          <section key={group.sessionName} aria-labelledby={headingId}>
            <Heading id={headingId} className="mb-2 text-small font-semibold text-ink-600">
              {group.sessionName} session
            </Heading>
            <ul className="grid gap-2">
              {group.items.map((item) => (
                <li key={item.termId}>
                  <Link
                    href={`/student/results/${item.termId}`}
                    className="flex min-h-16 items-center gap-3 rounded-lg border border-line bg-paper px-4 py-3 shadow-1 outline-none hover:border-brand-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                  >
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <span className="font-semibold text-ink-900">
                        {item.termName} report card
                      </span>
                      <span className="text-small text-ink-600">
                        {item.className} · Published {formatTimestampDate(item.publishedAt)}
                      </span>
                    </span>
                    <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-ink-600" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
