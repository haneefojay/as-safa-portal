import type { Metadata } from 'next';
import Link from 'next/link';
import { PageIntro, Section } from '@/components/site/section';
import { enquireButtonClasses } from '@/components/site/styles';
import { ABOUT, FALLBACK_MOTTO, PROMISE, VALUES, VERSE } from '@/content/site';
import { getSiteSchool } from '@/lib/api-public';

export const revalidate = 300;

export const metadata: Metadata = {
  title: 'About the school',
  description: ABOUT.intro,
  alternates: { canonical: '/about' },
};

/** FE-8.1 About: story, mission, values, leadership. TODO(content): the school's own text (Q16). */
export default async function AboutPage() {
  const school = await getSiteSchool();
  const motto = school?.motto ?? FALLBACK_MOTTO;

  return (
    <>
      <PageIntro title="About the school" intro={ABOUT.intro} />

      <Section>
        <div className="grid gap-10 lg:grid-cols-[1.4fr_1fr] lg:gap-16">
          <div className="grid max-w-[68ch] content-start gap-4 text-control text-ink-900">
            {ABOUT.story.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
          <aside className="grid content-start gap-3 rounded-lg bg-accent-50 p-6">
            <h2 className="text-h3 text-brand-900">Our mission</h2>
            <p className="text-control text-ink-900">{ABOUT.mission}</p>
            <p className="text-body font-semibold text-accent-800">{motto}</p>
          </aside>
        </div>
      </Section>

      <Section
        id="values"
        className="border-t border-line"
        title="Our values"
        intro={`${PROMISE.join('. ')}.`}
      >
        <dl className="grid gap-x-10 sm:grid-cols-2">
          {VALUES.map((value) => (
            <div key={value.name} className="grid gap-1 border-t border-line py-5">
              <dt className="text-h2 text-brand-900">{value.name}</dt>
              <dd className="text-body text-ink-600">{value.line}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-8 text-body text-ink-600">
          “{VERSE.text}” <span className="whitespace-nowrap">({VERSE.reference})</span>
        </p>
      </Section>

      {ABOUT.leadership.length > 0 ? (
        <Section id="leadership" className="border-t border-line" title="Leadership">
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {ABOUT.leadership.map((person) => (
              <li key={person.role} className="grid gap-0.5 border-t border-line pt-4">
                <span className="text-h3 text-brand-900">{person.name}</span>
                <span className="text-body text-ink-600">{person.role}</span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section tone="navy" title="Come and see the school">
        <Link href="/admissions#enquire" className={enquireButtonClasses('lg')}>
          Enquire about admission
        </Link>
      </Section>
    </>
  );
}
