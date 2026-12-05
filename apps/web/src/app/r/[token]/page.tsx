import {
  formatPhoneForDisplay,
  normaliseNigerianPhone,
  type PublicReportCard,
  type PublicSchool,
} from '@asafa/shared';
import { Download } from 'lucide-react';
import type { Metadata } from 'next';
import { ReportCard } from '@/components/report-card/report-card';
import { Crest, SCHOOL_NAME } from '@/components/shells/crest';
import { Input } from '@/components/ui/input';
import { buttonVariants } from '@/components/ui/button';
import { getPublicSchool } from '@/lib/api-server';
import { formatTimestampDate } from '@/lib/dates';
import { loadParentResults } from '@/lib/parent-results';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Results',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

type PageProps = {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string | string[] }>;
};

/**
 * Parent results page (FE-6.1, ADR-0014): the link in the results SMS. A server component with
 * no client components, so it works with JavaScript off on any phone. Every failure that could
 * tell an outsider something about a link (unknown, revoked, unpublished) shows the same page.
 */
export default async function ParentResultsPage({ params, searchParams }: PageProps) {
  const [{ token }, { error }] = await Promise.all([params, searchParams]);
  const result = await loadParentResults(token);

  if (result.kind === 'card') return <ResultsView token={token} card={result.card} />;

  const school = await getPublicSchool();
  if (result.kind === 'verify') {
    return (
      <Frame school={school}>
        <VerifyForm token={token} error={typeof error === 'string' ? error : undefined} />
      </Frame>
    );
  }
  return (
    <Frame school={school}>
      <Message
        title={
          result.kind === 'not-found'
            ? 'This link is not valid or the results are not available.'
            : result.kind === 'rate-limited'
              ? 'Too many requests from this network.'
              : 'The results cannot be shown right now.'
        }
      >
        {result.kind === 'not-found' ? (
          <ContactSchool phone={school?.phone ?? null} lead="Please contact the school" />
        ) : (
          <p>Wait a minute, then open the link again.</p>
        )}
      </Message>
    </Frame>
  );
}

type SchoolLike = Pick<PublicSchool, 'name' | 'logoUrl'> | null;

/** Slim header (crest and school name) over the page. No navigation: parents have no account. */
function Frame({ school, children }: { school: SchoolLike; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-canvas print:bg-paper">
      <header className="border-t-2 border-brand-600 border-b border-b-line bg-paper print:hidden">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          {school?.logoUrl ? (
            // A small school-supplied file; next/image would add client JavaScript here.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={school.logoUrl} alt="" className="size-9 object-contain" />
          ) : (
            <Crest className="h-9" />
          )}
          <p className="font-semibold text-ink-900">{school?.name ?? SCHOOL_NAME}</p>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-3xl px-4 py-6 print:p-0">
        {children}
      </main>
    </div>
  );
}

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-md py-6">
      <h1 className="text-h2 font-semibold text-ink-900">{title}</h1>
      <div className="mt-2 text-body text-ink-600">{children}</div>
    </div>
  );
}

/** "Please contact the school on 0803 123 4567." with a tap-to-call link when a phone is set. */
function ContactSchool({ phone, lead }: { phone: string | null; lead: string }) {
  if (!phone) return <p>{lead}.</p>;
  const e164 = normaliseNigerianPhone(phone);
  return (
    <p>
      {lead} on{' '}
      <a
        href={`tel:${e164 ?? phone.replace(/[^\d+]/g, '')}`}
        className="font-semibold whitespace-nowrap text-brand-600 underline underline-offset-4"
      >
        {e164 ? formatPhoneForDisplay(e164) : phone}
      </a>
      .
    </p>
  );
}

const VERIFY_ERRORS: Record<string, string> = {
  empty: 'Enter the Admission Number.',
  mismatch: 'This Admission Number does not match. Check it and try again.',
  locked: 'Too many tries. Wait 10 minutes, then try again.',
  'not-found': 'This link is not valid or the results are not available.',
  unavailable: 'The results cannot be shown right now. Try again in a minute.',
};

/** Shown only when the school switched on the Admission Number check (Q19). */
function VerifyForm({ token, error }: { token: string; error: string | undefined }) {
  const message = error ? VERIFY_ERRORS[error] : undefined;
  return (
    <div className="mx-auto max-w-md py-6">
      <h1 className="text-h2 font-semibold text-ink-900">Enter your child’s Admission Number</h1>
      <p className="mt-2 text-body text-ink-600">
        The school asks for it before showing results. It is on your child’s school documents.
      </p>
      {/* A plain form (no JavaScript needed); the route handler redirects back here. */}
      <form
        method="post"
        action={`/r/${encodeURIComponent(token)}/verify`}
        className="mt-5 grid gap-2"
      >
        <label htmlFor="admissionNumber" className="text-small font-semibold text-ink-600">
          Admission Number
        </label>
        <Input
          id="admissionNumber"
          name="admissionNumber"
          required
          maxLength={50}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="ASA/2026/001"
          aria-invalid={message ? true : undefined}
          aria-describedby={message ? 'admissionNumber-error' : undefined}
        />
        {message ? (
          <p id="admissionNumber-error" role="alert" className="text-small text-danger-600">
            {message}
          </p>
        ) : null}
        <button type="submit" className={cn(buttonVariants({ size: 'lg', block: true }), 'mt-2')}>
          Show results
        </button>
      </form>
    </div>
  );
}

function ResultsView({ token, card }: { token: string; card: PublicReportCard }) {
  const childName = `${card.student.otherNames} ${card.student.surname}`;
  return (
    <Frame school={card.school}>
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div className="min-w-0">
          <h1 className="text-h2 font-semibold text-ink-900">
            {childName}’s {card.term.name} results
          </h1>
          <p className="text-small text-ink-600">
            {card.class.name}, {card.term.sessionName} session. Published{' '}
            {formatTimestampDate(card.publishedAt)}.
          </p>
        </div>
        <a
          href={`/api/v1/public/results/${encodeURIComponent(token)}/pdf`}
          download
          className={buttonVariants({ variant: 'secondary' })}
        >
          <Download aria-hidden="true" />
          Download PDF
        </a>
      </div>
      <ReportCard card={card} compact className="mt-4" />
      <div className="mt-4 text-small text-ink-600 print:hidden">
        <ContactSchool
          phone={card.school.phone}
          lead="Questions about these results? Call the school"
        />
      </div>
    </Frame>
  );
}
