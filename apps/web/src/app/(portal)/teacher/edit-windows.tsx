import { type MyEditWindow } from '@asafa/shared';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { Card, CardDescription, CardHeader } from '@/components/ui/card';
import { formatDateTime } from '@/lib/dates';

/** A score sheet or comments page for a past term, opened with `?termId=`. */
function withTerm(path: string, termId: string): string {
  return `${path}?termId=${encodeURIComponent(termId)}`;
}

/**
 * Q28: past terms an Admin reopened for corrections, with a link to each score sheet (and the
 * comments, for the class teacher). Shown first on the teacher home because the window closes.
 */
export function EditWindows({ windows }: { windows: readonly MyEditWindow[] }) {
  if (windows.length === 0) return null;
  return (
    <section aria-labelledby="corrections" className="grid gap-3">
      <h2 id="corrections" className="text-h2">
        Corrections open
      </h2>
      {windows.map((window) => {
        const term = `${window.term.name} ${window.term.sessionName}`;
        return (
          <Card key={`${window.classId}-${window.term.id}`} className="border-warning-600/30">
            <CardHeader className="pb-2 sm:pb-3">
              <div>
                <h3 className="text-h3">
                  {window.className}, {term}
                </h3>
                <CardDescription>
                  The school office reopened these results. You can correct them until{' '}
                  <span className="font-semibold text-ink-900">
                    {formatDateTime(window.editableUntil)}
                  </span>
                  .
                </CardDescription>
              </div>
            </CardHeader>
            <ul className="divide-y divide-line border-t border-line">
              {window.subjects.map((subject) => (
                <CorrectionLink
                  key={subject.subjectId}
                  href={withTerm(
                    `/teacher/scores/${window.classId}/${subject.subjectId}`,
                    window.term.id,
                  )}
                  label={`${subject.subjectName} scores`}
                />
              ))}
              {window.isClassTeacher ? (
                <CorrectionLink
                  href={withTerm(`/teacher/comments/${window.classId}`, window.term.id)}
                  label="Class teacher’s comments"
                />
              ) : null}
              {window.isClassTeacher ? (
                <CorrectionLink
                  href={withTerm(`/teacher/conduct/${window.classId}`, window.term.id)}
                  label="Attendance and ratings"
                />
              ) : null}
            </ul>
          </Card>
        );
      })}
    </section>
  );
}

function CorrectionLink({ href, label }: { href: string; label: string }) {
  return (
    <li>
      <Link
        href={href}
        className="flex min-h-12 items-center justify-between gap-3 px-4 py-3 font-semibold text-ink-900 hover:bg-subtle sm:px-6"
      >
        {label}
        <ChevronRight className="size-4 shrink-0 text-ink-600" aria-hidden="true" />
      </Link>
    </li>
  );
}
