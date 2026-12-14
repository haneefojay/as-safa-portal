import type { Metadata } from 'next';
import Link from 'next/link';
import { PageIntro, Section } from '@/components/site/section';
import { enquireButtonClasses } from '@/components/site/styles';
import { BOARDING, PROGRAMMES, SECTIONS } from '@/content/site';

export const metadata: Metadata = {
  title: 'Academics',
  description:
    'Early Years, Primary, Junior and Senior Secondary at As-Safa Academy: Islamic and modern education, Qur’an memorisation, day and boarding.',
  alternates: { canonical: '/academics' },
};

/** FE-8.1 Academics: the four sections and what the school offers (flyer). */
export default function AcademicsPage() {
  return (
    <>
      <PageIntro
        title="Academics"
        intro="Islamic and modern education at every stage, from the Early Years Foundation Stage to Senior Secondary."
      />

      <Section id="sections" title="School sections">
        <div className="grid gap-5 sm:grid-cols-2">
          {SECTIONS.map((section) => (
            <section
              key={section.level}
              aria-labelledby={`section-${section.level}`}
              className="grid content-start gap-2 rounded-lg border border-line p-6"
            >
              <p className="text-small font-semibold text-accent-800">{section.stage}</p>
              <h3 id={`section-${section.level}`} className="text-h2 text-brand-900">
                {section.name}
              </h3>
              <p className="text-body text-ink-600">{section.line}</p>
            </section>
          ))}
        </div>
      </Section>

      <Section id="programmes" tone="cream" title="What every child receives">
        <ul className="grid gap-x-10 sm:grid-cols-2">
          {PROGRAMMES.map((programme) => (
            <li key={programme.name} className="grid gap-1 border-t border-accent-200 py-5">
              <h3 className="text-h3 text-brand-900">{programme.name}</h3>
              <p className="text-body text-ink-600">{programme.line}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="boarding" title={BOARDING.title}>
        <div className="grid justify-items-start gap-6">
          <p className="max-w-2xl text-control text-ink-900">{BOARDING.line}</p>
          <Link href="/admissions#enquire" className={enquireButtonClasses('lg')}>
            Enquire about admission
          </Link>
        </div>
      </Section>
    </>
  );
}
