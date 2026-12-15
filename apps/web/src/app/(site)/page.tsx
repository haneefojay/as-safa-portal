import Link from 'next/link';
import { SCHOOL_NAME } from '@/components/shells/crest';
import { SchoolLogo } from '@/components/shells/school-logo';
import { PhoneLink } from '@/components/site/contact-links';
import { NewsCard } from '@/components/site/news-card';
import { Section } from '@/components/site/section';
import { containerClasses, enquireButtonClasses } from '@/components/site/styles';
import { buttonVariants } from '@/components/ui/button';
import {
  ABOUT,
  BOARDING,
  CONTACT,
  FALLBACK_ADDRESS,
  FALLBACK_MOTTO,
  PROMISE,
  SECTIONS,
  VALUES,
  VERSE,
  mapsUrl,
} from '@/content/site';
import { siteEnv } from '@/env';
import { getPublicNews, getSiteSchool } from '@/lib/api-public';
import { cn } from '@/lib/utils';

// ISR: rebuilt at most every 5 minutes, and at once when news is published (/api/revalidate).
export const revalidate = 300;

export default async function HomePage() {
  const [school, news] = await Promise.all([getSiteSchool(), getPublicNews(1, 3)]);
  const name = school?.name ?? SCHOOL_NAME;
  const motto = school?.motto ?? FALLBACK_MOTTO;
  const address = school?.address || FALLBACK_ADDRESS;
  const phone = school?.phone ?? CONTACT.phones[0];

  return (
    <>
      <SchoolJsonLd name={name} address={address} phone={phone} logoUrl={school?.logoUrl} />

      {/* Hero. TODO(content): a real photograph of the school replaces the crest panel (Q16). */}
      <div className="border-b border-line">
        <div
          className={cn(
            containerClasses,
            'grid items-center gap-10 py-12 lg:grid-cols-[1.15fr_1fr] lg:gap-16 lg:py-20',
          )}
        >
          <div className="grid justify-items-start gap-5">
            <p className="text-control font-semibold text-accent-800">{motto}</p>
            <h1 className="text-display font-bold text-brand-900">
              Islamic and modern education, from Nursery to S.S.S.
            </h1>
            <p className="max-w-xl text-control text-ink-600">{ABOUT.intro}</p>
            <div className="flex w-full flex-wrap gap-3 pt-1">
              <Link href="/admissions#enquire" className={enquireButtonClasses('lg')}>
                Enquire about admission
              </Link>
              <Link
                href="/academics"
                className={buttonVariants({ variant: 'secondary', size: 'lg' })}
              >
                Our school sections
              </Link>
            </div>
          </div>
          <figure className="grid place-items-center gap-6 rounded-lg bg-accent-50 px-6 py-10 text-center lg:py-14">
            <SchoolLogo logoUrl={school?.logoUrl} className="h-36 max-w-48 lg:h-48" />
            <blockquote className="grid gap-1">
              <p className="text-h2 text-brand-900">“{VERSE.text}”</p>
              <footer className="text-small text-ink-600">{VERSE.reference}</footer>
            </blockquote>
          </figure>
        </div>
      </div>

      <Section id="values" title="What we stand for" intro={`${PROMISE.join('. ')}.`}>
        <dl className="grid gap-x-10 sm:grid-cols-2">
          {VALUES.map((value) => (
            <div key={value.name} className="grid gap-1 border-t border-line py-5">
              <dt className="flex items-center gap-3 text-h2 text-brand-900">
                <span aria-hidden="true" className="h-5 w-1 rounded-full bg-accent-500" />
                {value.name}
              </dt>
              <dd className="pl-4 text-body text-ink-600">{value.line}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section
        id="sections"
        tone="cream"
        title="From Nursery to Senior Secondary"
        intro={`One school for every stage. ${BOARDING.line}`}
      >
        <ol className="grid gap-0 lg:grid-cols-4 lg:gap-6">
          {SECTIONS.map((section, index) => (
            <li
              key={section.level}
              className="relative grid content-start gap-1 pb-8 pl-8 lg:pt-8 lg:pb-0 lg:pl-0"
            >
              {/* The journey line: down the left on phones, across the top from 1024 px. */}
              <span
                aria-hidden="true"
                className={cn(
                  'absolute bg-accent-500',
                  'top-2 bottom-0 left-[5px] w-0.5 lg:top-[5px] lg:right-[-1.5rem] lg:bottom-auto lg:left-0 lg:h-0.5 lg:w-auto',
                  index === SECTIONS.length - 1 && 'hidden lg:hidden',
                )}
              />
              <span
                aria-hidden="true"
                className="absolute top-1 left-0 size-3 rounded-full border-2 border-accent-500 bg-brand-900 lg:top-0"
              />
              <h3 className="text-h3 text-brand-900">{section.name}</h3>
              <p className="text-small font-semibold text-accent-800">{section.stage}</p>
              <p className="text-body text-ink-600">{section.line}</p>
            </li>
          ))}
        </ol>
      </Section>

      {news.items.length > 0 ? (
        <Section id="news" title="Latest news">
          <div className="grid gap-5 md:grid-cols-3">
            {news.items.map((post) => (
              <NewsCard key={post.slug} post={post} />
            ))}
          </div>
          <Link href="/news" className={cn(buttonVariants({ variant: 'secondary' }), 'mt-8')}>
            All news
          </Link>
        </Section>
      ) : null}

      <Section id="visit" className="border-t border-line" title="Visit or call the school">
        <div className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
          <div className="grid gap-2 text-control">
            <address className="max-w-xl not-italic text-ink-900">{address}</address>
            <p className="text-ink-600">
              Call <PhoneLink phone={phone} className="font-semibold text-brand-600" /> or{' '}
              <a
                href={mapsUrl(address)}
                className="font-semibold text-brand-600 underline"
                rel="noopener noreferrer"
              >
                find us on Google Maps
              </a>
              .
            </p>
          </div>
          <Link href="/admissions#enquire" className={enquireButtonClasses('lg')}>
            Enquire about admission
          </Link>
        </div>
      </Section>
    </>
  );
}

/** schema.org `School` for search engines (FE-8.1). */
function SchoolJsonLd({
  name,
  address,
  phone,
  logoUrl,
}: {
  name: string;
  address: string;
  phone: string;
  logoUrl: string | null | undefined;
}) {
  const origin = siteEnv().APP_ORIGIN;
  const data = {
    '@context': 'https://schema.org',
    '@type': 'School',
    name,
    url: origin,
    telephone: phone,
    email: CONTACT.email,
    address: {
      '@type': 'PostalAddress',
      streetAddress: address,
      addressLocality: 'Agbara-Igbesa',
      addressRegion: 'Ogun State',
      addressCountry: 'NG',
    },
    ...(logoUrl ? { logo: new URL(logoUrl, origin).toString() } : {}),
  };
  return (
    <script
      type="application/ld+json"
      // JSON in a script tag: escape "<" so text from Settings cannot close the tag.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  );
}
