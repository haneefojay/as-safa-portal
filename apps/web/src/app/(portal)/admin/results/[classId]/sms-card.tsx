'use client';

import type { Publication, PublicationSms, SmsLogList, SmsStatus } from '@asafa/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardLabel,
} from '@/components/ui/card';
import { apiClient } from '@/lib/api-client';
import { formatMaskedPhone } from '@/lib/phone-display';
import {
  SMS_QUERY_ROOT,
  RetryFailedButton,
  SmsRowAction,
  SmsStatusCell,
} from '../../sms/sms-parts';

const PROBLEMS: SmsStatus[] = ['FAILED', 'UNDELIVERABLE'];
const SHOWN = 10;

/**
 * FE-6.2 class SMS panel: the parent texts of the published version, updating while texts are
 * still waiting, the ones that need attention (retry, or correct the phone and resend), and a
 * link to the full log. Hidden until the class has been published.
 */
export function SmsCard({
  publication: initial,
  classId,
  termId,
}: {
  publication: Publication;
  classId: string;
  termId: string;
}) {
  const router = useRouter();
  // Same data the page loaded, polled while texts are waiting so the counts move by themselves.
  const { data: publication } = useQuery({
    // Keyed by version, so a publish or republish on this page starts from its own response.
    queryKey: [SMS_QUERY_ROOT, 'publication', classId, termId, initial.id, initial.version],
    queryFn: ({ signal }) =>
      apiClient.get<Publication>(`/classes/${classId}/terms/${termId}/publication`, { signal }),
    initialData: initial,
    // The page just loaded it; refetched by the poll below or after a retry (invalidated).
    staleTime: 30_000,
    refetchInterval: (q) => ((q.state.data?.sms?.pending ?? 0) > 0 ? 3000 : false),
  });
  const sms = publication.sms;
  if (!publication.id || !sms) return null;
  const problems = sms.failed + sms.undeliverable;

  return (
    <Card id="parent-texts" className="scroll-mt-24">
      <CardHeader>
        <div>
          <CardLabel>Parent texts</CardLabel>
          <CardDescription>
            {publication.version > 1
              ? `Texts for version ${publication.version}: only parents whose child’s results changed are texted again.`
              : 'One text with a results link to each student’s parent.'}
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="grid gap-4">
        <Counts sms={sms} />
        {problems > 0 ? <ProblemRows publicationId={publication.id} sms={sms} /> : null}
      </CardContent>
      <CardFooter className="flex-wrap justify-between gap-3">
        <Link
          href={`/admin/sms?kind=RESULTS_LINK&sourceId=${publication.id}`}
          className="text-small font-semibold text-brand-600 hover:underline"
        >
          Open these texts in the SMS log
        </Link>
        <RetryFailedButton
          kind="RESULTS_LINK"
          sourceId={publication.id}
          failed={sms.failed}
          onDone={() => router.refresh()}
        />
      </CardFooter>
    </Card>
  );
}

function Counts({ sms }: { sms: PublicationSms }) {
  const items = [
    {
      label: 'Sent',
      value: sms.sent + sms.delivered,
      hint: sms.delivered > 0 ? `${sms.delivered} confirmed delivered` : null,
    },
    { label: 'Waiting', value: sms.pending, hint: null },
    { label: 'Failed', value: sms.failed, hint: null },
    { label: 'Undeliverable', value: sms.undeliverable, hint: null },
    {
      label: 'Skipped',
      value: sms.skipped,
      hint: sms.skipped > 0 ? 'No valid parent phone' : null,
    },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5" aria-live="polite">
      {items.map((item) => (
        <div key={item.label} className="grid gap-0.5 rounded-md bg-subtle p-3">
          <dt className="text-small text-ink-600">{item.label}</dt>
          <dd className="text-h3 font-bold text-ink-900 tabular-nums">{item.value}</dd>
          {item.hint ? <dd className="text-micro text-ink-600">{item.hint}</dd> : null}
        </div>
      ))}
    </dl>
  );
}

/** Failed and undeliverable texts of this publication, each with its fix. */
function ProblemRows({ publicationId, sms }: { publicationId: string; sms: PublicationSms }) {
  const rows = useQuery({
    // The counts in the key refetch the rows when a retry or resend changes them.
    queryKey: [SMS_QUERY_ROOT, 'problems', publicationId, sms.failed, sms.undeliverable],
    queryFn: async ({ signal }) => {
      const lists = await Promise.all(
        PROBLEMS.map((status) =>
          apiClient.get<SmsLogList>('/sms-logs', {
            signal,
            query: { kind: 'RESULTS_LINK', sourceId: publicationId, status, pageSize: SHOWN },
          }),
        ),
      );
      return lists.flatMap((list) => list.items);
    },
  });

  if (rows.isPending) {
    return (
      <div className="grid gap-2" aria-label="Loading texts that need attention">
        <Skeleton className="h-12" />
        <Skeleton className="h-12" />
      </div>
    );
  }
  if (rows.isError) {
    return (
      <p className="text-small text-danger-600">
        Could not load the texts that need attention. Open the SMS log instead.
      </p>
    );
  }
  return (
    <section aria-labelledby="sms-problems" className="grid gap-2">
      <h3 id="sms-problems" className="text-small font-semibold text-ink-900">
        Need attention
      </h3>
      <ul className="divide-y divide-line rounded-md border border-line">
        {rows.data.map((item) => (
          <li key={item.id} className="grid gap-2 p-3 sm:grid-cols-[1fr_auto] sm:items-start">
            <div className="grid gap-1">
              <p className="font-semibold text-ink-900">
                {item.studentName ?? 'Student'}{' '}
                <span className="font-normal whitespace-nowrap text-ink-600 tabular-nums">
                  {formatMaskedPhone(item.phone)}
                </span>
              </p>
              <SmsStatusCell item={item} />
            </div>
            <SmsRowAction item={item} />
          </li>
        ))}
      </ul>
    </section>
  );
}
