import type { Metadata } from 'next';
import { PhoneLink, WhatsAppLink } from '@/components/site/contact-links';
import { EnquiryForm } from '@/components/site/enquiry-form';
import { PageIntro, Section } from '@/components/site/section';
import { CONTACT, ENQUIRY_INTRO, FALLBACK_ADDRESS, mapsUrl } from '@/content/site';
import { getSiteSchool } from '@/lib/api-public';

export const revalidate = 300;

export const metadata: Metadata = {
  title: 'Contact',
  description:
    'Address, phone numbers and WhatsApp for As-Safa Academy, Agbara-Igbesa, Ogun State.',
  alternates: { canonical: '/contact' },
};

/**
 * FE-8.1 Contact. The map is a link to Google Maps, not an embed: an embed is heavy on slow data
 * and a static map image needs an API key (TODO(content): the school's exact map pin).
 */
export default async function ContactPage() {
  const school = await getSiteSchool();
  const address = school?.address || FALLBACK_ADDRESS;
  const phones = school?.phone
    ? [school.phone, ...CONTACT.phones.filter((phone) => phone !== school.phone)]
    : CONTACT.phones;

  return (
    <>
      <PageIntro title="Contact the school" intro="Call, send a WhatsApp message or visit us." />

      <Section>
        <dl className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="grid content-start gap-2">
            <dt className="text-h3 text-brand-900">Address</dt>
            <dd className="grid gap-2 text-body text-ink-900">
              <address className="not-italic">{address}</address>
              <a
                href={mapsUrl(address)}
                className="font-semibold text-brand-600 underline"
                rel="noopener noreferrer"
              >
                Open in Google Maps
              </a>
            </dd>
          </div>
          <div className="grid content-start gap-2">
            <dt className="text-h3 text-brand-900">Phone</dt>
            <dd className="grid gap-1 text-body">
              {phones.map((phone) => (
                <PhoneLink key={phone} phone={phone} className="font-semibold text-brand-600" />
              ))}
            </dd>
          </div>
          <div className="grid content-start gap-2">
            <dt className="text-h3 text-brand-900">WhatsApp</dt>
            <dd className="text-body">
              <WhatsAppLink phone={CONTACT.whatsapp} className="font-semibold text-brand-600" />
            </dd>
          </div>
          <div className="grid content-start gap-2">
            <dt className="text-h3 text-brand-900">Email</dt>
            <dd className="text-body">
              <a
                href={`mailto:${CONTACT.email}`}
                className="font-semibold break-all text-brand-600 underline"
              >
                {CONTACT.email}
              </a>
            </dd>
          </div>
          {CONTACT.officeHours ? (
            <div className="grid content-start gap-2">
              <dt className="text-h3 text-brand-900">Office hours</dt>
              <dd className="text-body text-ink-900">{CONTACT.officeHours}</dd>
            </div>
          ) : null}
        </dl>
      </Section>

      <Section id="enquire" tone="cream" title="Send an enquiry" intro={ENQUIRY_INTRO}>
        <div className="max-w-3xl rounded-lg bg-paper p-5 sm:p-8">
          <EnquiryForm phone={phones[0] ?? CONTACT.phones[0]} />
        </div>
      </Section>
    </>
  );
}
