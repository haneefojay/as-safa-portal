import type { ImportType } from '@asafa/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Notice } from '@/components/notice';
import { PageHeader } from '@/components/page-header';
import { StepIndicator } from '@/components/step-indicator';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getAcademicContext } from '@/lib/api-server';
import { IMPORT_STEPS, importTypeFromParam, templateHref } from '@/lib/imports';
import { UploadStep } from './upload-step';

export const metadata: Metadata = { title: 'New import' };

const COLUMNS: Record<ImportType, { required: string; optional: string | null }> = {
  STUDENTS: {
    required:
      'Student ID, Admission Number, First name, Last name, Date of birth (DD/MM/YYYY), Parent phone, Class, Home address and State of origin.',
    optional:
      'Middle name, Department (SS classes only) and Residency (Day or Boarding; Day if empty).',
  },
  TEACHERS: { required: 'Teacher ID, First name, Last name and Phone.', optional: null },
};

/** FE-3.1 step 1: template, then upload. */
export default async function NewImportPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string | string[] }>;
}) {
  const type = importTypeFromParam((await searchParams).type);
  if (!type) redirect('/admin/imports');

  const session = type === 'STUDENTS' ? (await getAcademicContext()).activeSession : null;
  const blocked = type === 'STUDENTS' && !session;
  const noun = type === 'STUDENTS' ? 'students' : 'teachers';
  const columns = COLUMNS[type];

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-6">
      <div>
        <PageHeader
          className="pb-4"
          title={`Import ${noun}`}
          description={
            session
              ? `Each student is added to the class named in the spreadsheet for the ${session.name} session.`
              : type === 'TEACHERS'
                ? 'Each teacher gets a login. Assign their classes and subjects afterwards.'
                : null
          }
          context={
            <Link href="/admin/imports" className="font-semibold text-brand-600 hover:underline">
              Imports
            </Link>
          }
        />
        <StepIndicator steps={IMPORT_STEPS} current={0} label="Import steps" />
      </div>

      {blocked ? (
        <Notice
          tone="warning"
          title="No current session is set"
          action={
            <Button asChild variant="secondary" size="sm">
              <Link href="/admin/academics/sessions">Go to Sessions and terms</Link>
            </Button>
          }
        >
          Students are imported into the current session&rsquo;s classes. Set the current session
          first, then come back.
        </Notice>
      ) : null}

      <Card>
        <CardHeader className="grid gap-1">
          <CardTitle>Start from the template</CardTitle>
          <CardDescription>
            It has the right columns, and drop-down lists for the choices. Your own spreadsheet
            works too if its column names are close.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <dl className="grid gap-3 text-small">
            <div className="grid gap-0.5">
              <dt className="text-ink-600">Required columns</dt>
              <dd className="text-ink-900">{columns.required}</dd>
            </div>
            {columns.optional ? (
              <div className="grid gap-0.5">
                <dt className="text-ink-600">Optional columns</dt>
                <dd className="text-ink-900">{columns.optional}</dd>
              </div>
            ) : null}
          </dl>
          <div>
            <Button asChild variant="secondary">
              {/* A plain GET of a static file; nothing to explain if it fails. */}
              <a href={templateHref(type)} download>
                Download {type === 'STUDENTS' ? 'student' : 'teacher'} template
              </a>
            </Button>
          </div>
        </CardContent>
      </Card>

      <UploadStep type={type} disabled={blocked} />
    </div>
  );
}
