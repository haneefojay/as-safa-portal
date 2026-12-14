import type { Metadata } from 'next';
import { PhoneLink, WhatsAppLink } from '@/components/site/contact-links';
import { EnquiryForm } from '@/components/site/enquiry-form';
import { PageIntro, Section } from '@/components/site/section';
import {
  ADMISSION_DOCUMENTS,
  ADMISSION_STEPS,
  BOARDING,
  CONTACT,
  ENQUIRY_INTRO,
} from '@/content/site';
import { getSiteSchool } from '@/lib/api-public';

export const revalidate = 300;

export const metadata: Metadata = {
  title: 'Admissions',
  description:
    'How to join As-Safa Academy, Nursery to SS3, day and boarding: the steps, the documents to bring, and an enquiry form.',
  alternates: { canonical: '/admissions' },
};

/**
 * FE-8.1 Admissions: information only (no online applications, brief §9) and the enquiry form
 * (FE-8.2). The flyer's entrance exam dates have passed, so no dates are shown.
 */
export default async function AdmissionsPage() {
  const school = await getSiteSchool();
  const phone = school?.phone ?? CONTACT.phones[0];

  return (
    <>
      <PageIntro
        title="Admissions"
        intro={`Admission is open from Nursery to SS3. ${BOARDING.line}`}
      />

      <Section id="steps" title="How admission works">
        <ol className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
          {ADMISSION_STEPS.map((step, index) => (
            <li
              key={step.title}
              className="grid content-start gap-2 border-t-2 border-accent-500 pt-4"
            >
              <span className="text-small font-semibold text-accent-800 tabular-nums">
                Step {index + 1}
              </span>
              <h3 className="text-h3 text-brand-900">{step.title}</h3>
              <p className="text-body text-ink-600">{step.line}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section id="documents" tone="cream" title="Documents to bring">
        <ul className="grid max-w-2xl list-disc gap-2 pl-6 text-control text-ink-900 marker:text-accent-800">
          {ADMISSION_DOCUMENTS.map((document) => (
            <li key={document}>{document}</li>
          ))}
        </ul>
      </Section>

      <Section id="enquire" title="Ask about a place" intro={ENQUIRY_INTRO}>
        <div className="grid gap-10 lg:grid-cols-[1.6fr_1fr] lg:gap-16">
          <EnquiryForm phone={phone} />
          <aside className="grid content-start gap-3 text-body">
            <h3 className="text-h3 text-brand-900">Prefer to talk?</h3>
            <p className="text-ink-600">
              Call <PhoneLink phone={phone} className="font-semibold text-brand-600" />
            </p>
            <p className="text-ink-600">
              WhatsApp{' '}
              <WhatsAppLink phone={CONTACT.whatsapp} className="font-semibold text-brand-600" />
            </p>
          </aside>
        </div>
      </Section>
    </>
  );
}
