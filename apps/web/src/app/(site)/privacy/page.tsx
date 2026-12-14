import { ENQUIRY_RETENTION_MONTHS } from '@asafa/shared';
import type { Metadata } from 'next';
import { PhoneLink } from '@/components/site/contact-links';
import { SCHOOL_NAME } from '@/components/shells/crest';
import { PageIntro } from '@/components/site/section';
import { containerClasses } from '@/components/site/styles';
import { CONTACT, FALLBACK_ADDRESS } from '@/content/site';
import { getSiteSchool } from '@/lib/api-public';
import { cn } from '@/lib/utils';

export const revalidate = 300;

export const metadata: Metadata = {
  title: 'Privacy notice',
  description: 'How As-Safa Academy uses the personal information it holds.',
  alternates: { canonical: '/privacy' },
};

/**
 * Privacy notice (security doc, NDPA notes). TODO(content): a draft that describes what the
 * system actually does; the school supplies and approves the final text before go-live.
 */
export default async function PrivacyPage() {
  const school = await getSiteSchool();
  const name = school?.name ?? SCHOOL_NAME;
  const address = school?.address || FALLBACK_ADDRESS;
  const phone = school?.phone ?? CONTACT.phones[0];

  return (
    <>
      <PageIntro
        title="Privacy notice"
        intro={`How ${name} uses the personal information it holds about pupils, parents and visitors to this website.`}
      />
      <div className={cn(containerClasses, 'py-12 lg:py-16')}>
        <div className="prose-news">
          <h2>Enquiries from this website</h2>
          <p>
            When you send an enquiry, the school keeps your name, phone number, your email if you
            give one, your child’s name and section if you give them, and your message. Only the
            school’s administrators can see them, and they use them only to reply to you. The school
            does not send you marketing and does not share your details with anyone else.
          </p>
          <p>
            Enquiries are deleted automatically {ENQUIRY_RETENTION_MONTHS} months after they arrive.
            To stop repeated automated messages, the website keeps a scrambled form of your internet
            address for the same period; it cannot be turned back into the address.
          </p>

          <h2>Pupils’ records and results</h2>
          <p>
            The school portal holds each pupil’s name, class, scores, report cards and a parent’s
            phone number, so that the school can keep academic records and tell parents when results
            are ready. Pupils and staff log in with accounts the school gives them. Each person sees
            only what their role needs, and changes to scores and results are recorded.
          </p>
          <p>
            Parents receive results by text message, through a private link for their own child. The
            school uses a text message provider only to deliver those messages.
          </p>

          <h2>Cookies</h2>
          <p>
            This website uses no advertising or tracking cookies. The portal sets one cookie to keep
            you logged in, which is removed when you log out.
          </p>

          <h2>Your rights</h2>
          <p>
            Under the Nigeria Data Protection Act 2023 you can ask the school what information it
            holds about you or your child, ask for it to be corrected, or ask for it to be deleted
            where the school no longer needs it. Contact the school office at {address}, or call{' '}
            <PhoneLink phone={phone} />.
          </p>
        </div>
      </div>
    </>
  );
}
