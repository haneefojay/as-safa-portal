import {
  MAX_PAGE_SIZE,
  type Paginated,
  type RolloverPreview,
  type SchoolClass,
} from '@asafa/shared';
import { CalendarPlus, CalendarX, ChevronLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { apiServer } from '@/lib/api-server';
import { resolvePromotionSession, sessionQuery } from '../sessions';
import { targetSessions } from './rollover';
import { RolloverScreen } from './rollover-screen';

export const metadata: Metadata = { title: 'Rollover' };

type Props = {
  searchParams: Promise<{ sessionId?: string | string[]; toSessionId?: string | string[] }>;
};

/** FE-7.2: preview and apply the end-of-session rollover into the next session. */
export default async function RolloverPage({ searchParams }: Props) {
  const [{ sessions, session: from }, { toSessionId }] = await Promise.all([
    resolvePromotionSession(searchParams),
    searchParams,
  ]);
  const back = (
    <Link
      href={`/admin/promotion${from ? sessionQuery(from.id) : ''}`}
      className="inline-flex min-h-11 items-center gap-1 rounded-md hover:text-ink-900"
    >
      <ChevronLeft className="size-4" aria-hidden="true" />
      Promotion
    </Link>
  );
  if (!from) {
    return (
      <>
        <PageHeader title="Rollover" context={back} />
        <EmptyState icon={<CalendarX />} title="There is no session yet." />
      </>
    );
  }
  const targets = targetSessions(sessions, from);
  const header = (
    <PageHeader
      title="Rollover"
      context={back}
      description={`Move students from ${from.name} into the next session, as recorded on the Promotion screen.`}
      className="pb-4"
    />
  );
  if (targets.length === 0) {
    return (
      <>
        {header}
        <EmptyState
          icon={<CalendarPlus />}
          title={`Create the session after ${from.name} first.`}
          description="The rollover places students in classes for a session that starts after this one."
          action={
            <Button asChild>
              <Link href="/admin/academics/sessions">Go to sessions and terms</Link>
            </Button>
          }
        />
      </>
    );
  }
  const wanted = typeof toSessionId === 'string' ? toSessionId : '';
  const to = targets.find((s) => s.id === wanted) ?? targets[0]!;
  const [preview, classes] = await Promise.all([
    apiServer<RolloverPreview>(
      `/sessions/${encodeURIComponent(from.id)}/rollover/preview?toSessionId=${encodeURIComponent(to.id)}`,
    ),
    apiServer<Paginated<SchoolClass>>(`/classes?pageSize=${MAX_PAGE_SIZE}`),
  ]);
  return (
    <>
      {header}
      {/* Keyed by target: another session starts from a fresh preview and result. */}
      <RolloverScreen key={to.id} preview={preview} targets={targets} classes={classes.items} />
    </>
  );
}
