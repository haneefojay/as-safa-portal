import type * as React from 'react';
import { cn } from '@/lib/utils';
import { containerClasses } from './styles';

const tones = {
  white: 'bg-paper',
  // Cream band (the flyer's paper colour); at most one or two per page.
  cream: 'bg-accent-50',
  navy: 'bg-brand-900 text-white',
} as const;

type SectionProps = {
  /** Heading of the section; becomes its accessible name. */
  title?: React.ReactNode;
  /** One line under the heading. */
  intro?: React.ReactNode;
  tone?: keyof typeof tones;
  id?: string;
  className?: string;
  children: React.ReactNode;
};

/** A website page section: a full-width band with a heading and contained content. */
export function Section({ title, intro, tone = 'white', id, className, children }: SectionProps) {
  const headingId = id ? `${id}-heading` : undefined;
  return (
    <section
      id={id}
      aria-labelledby={title ? headingId : undefined}
      className={cn(tones[tone], 'py-12 lg:py-20', className)}
    >
      <div className={containerClasses}>
        {title ? (
          <div className="mb-8 grid max-w-2xl gap-2 lg:mb-10">
            <h2
              id={headingId}
              className={cn('text-h1', tone === 'navy' ? 'text-white' : 'text-brand-900')}
            >
              {title}
            </h2>
            {intro ? (
              <p className={cn('text-body', tone === 'navy' ? 'text-brand-100' : 'text-ink-600')}>
                {intro}
              </p>
            ) : null}
          </div>
        ) : null}
        {children}
      </div>
    </section>
  );
}

/** Top of an inner page: the title and one line, on white with a short gold rule. */
export function PageIntro({ title, intro }: { title: string; intro?: React.ReactNode }) {
  return (
    <div className="border-b border-line bg-paper">
      <div className={cn(containerClasses, 'grid max-w-[var(--content-max)] gap-3 py-10 lg:py-16')}>
        <span aria-hidden="true" className="block h-1 w-10 rounded-full bg-accent-500" />
        <h1 className="text-display font-bold text-brand-900">{title}</h1>
        {intro ? <p className="max-w-2xl text-body text-ink-600 lg:text-control">{intro}</p> : null}
      </div>
    </div>
  );
}
