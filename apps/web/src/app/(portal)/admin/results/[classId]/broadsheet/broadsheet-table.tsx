import type { Broadsheet, BroadsheetCell, GradeBandInput } from '@asafa/shared';
import { formatAverage, formatPosition } from '@/lib/results';
import { cn } from '@/lib/utils';
import { type BroadsheetSort, isFailing, sortRows } from './broadsheet';

type BroadsheetTableProps = {
  broadsheet: Broadsheet;
  sort: BroadsheetSort;
  /** The class level's lowest band (see `failBand`); null highlights nothing. */
  fail: GradeBandInput | null;
};

type Score = NonNullable<BroadsheetCell['components']>['test1'];

const num = 'px-2.5 py-2 text-right tabular-nums whitespace-nowrap';
/** The student column stays put while the table scrolls sideways. */
const stickyName = 'sticky left-0 border-r border-line text-left';
const headCell = 'bg-subtle px-2.5 py-2 text-small font-semibold text-ink-600';

function score(value: Score): string {
  return value === null ? '—' : String(value);
}

function NotOffered() {
  return <span className="sr-only">Not offered</span>;
}

function TotalCell({ cell, failing }: { cell: BroadsheetCell; failing: boolean }) {
  if (cell.total === null) {
    return (
      <td className={num}>
        <span aria-hidden="true">—</span>
        <span className="sr-only">Not complete</span>
      </td>
    );
  }
  return (
    <td className={cn(num, failing && 'bg-danger-50 font-semibold text-danger-700')}>
      {cell.total}
      {cell.grade ? <span className="ml-1.5 text-micro text-ink-600">{cell.grade}</span> : null}
      {failing ? <span className="sr-only"> (below the pass mark)</span> : null}
    </td>
  );
}

/**
 * FE-5.4 broadsheet: a plain table (no client JavaScript) with a sticky header and a sticky
 * student column, inside its own scroll box so both stay visible. A subject the student does not
 * offer (SS) is an empty cell, not 0; an incomplete one shows "—". Totals in the fail band are
 * tinted, with the grade beside them so colour is not the only cue. Footer rows give the class
 * average, highest and lowest per subject.
 */
export function BroadsheetTable({ broadsheet, sort, fail }: BroadsheetTableProps) {
  const { subjects, summary } = broadsheet;
  const components = broadsheet.detail === 'components';
  const span = components ? 4 : 1;
  const rows = sortRows(broadsheet.students, sort);

  const footer = (
    label: string,
    value: (subject: Broadsheet['subjects'][number]) => string,
    overall?: string,
  ) => (
    <tr className="border-t border-line">
      <th scope="row" className={cn(stickyName, 'bg-subtle px-2.5 py-2 text-small font-semibold')}>
        {label}
      </th>
      {subjects.map((subject) => (
        <td key={subject.subjectId} colSpan={span} className={cn(num, 'bg-subtle')}>
          {value(subject)}
        </td>
      ))}
      <td className={cn(num, 'bg-subtle')} />
      <td className={cn(num, 'bg-subtle font-semibold')}>{overall ?? ''}</td>
      <td className={cn(num, 'bg-subtle')} />
    </tr>
  );

  return (
    <div
      role="region"
      aria-label={`Broadsheet for ${broadsheet.class.name}`}
      tabIndex={0}
      className="max-h-[75dvh] overflow-auto rounded-lg border border-line bg-paper shadow-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
    >
      <table className="w-full border-separate border-spacing-0 text-small text-ink-900">
        <caption className="sr-only">
          {broadsheet.class.name} broadsheet, {broadsheet.term.name} {broadsheet.term.sessionName}:
          one row per student, sorted by {sort === 'position' ? 'position' : 'name'}.
        </caption>
        <thead className="sticky top-0 z-20">
          <tr>
            <th
              scope="col"
              rowSpan={components ? 2 : 1}
              className={cn(
                stickyName,
                headCell,
                'z-30 w-32 border-b align-bottom sm:w-auto sm:min-w-44',
              )}
            >
              Student
            </th>
            {subjects.map((subject) => (
              <th
                key={subject.subjectId}
                scope="col"
                colSpan={span}
                className={cn(
                  headCell,
                  'max-w-32 min-w-16 border-b border-line align-bottom text-pretty',
                  components ? 'border-l text-center' : 'text-right',
                )}
              >
                {subject.name}
              </th>
            ))}
            {['Total', 'Average', 'Position'].map((label) => (
              <th
                key={label}
                scope="col"
                rowSpan={components ? 2 : 1}
                className={cn(headCell, 'border-b border-l border-line text-right align-bottom')}
              >
                {label}
              </th>
            ))}
          </tr>
          {components ? (
            <tr>
              {subjects.map((subject) =>
                ['T1', 'T2', 'Exam', 'Total'].map((label, i) => (
                  <th
                    key={`${subject.subjectId}-${label}`}
                    scope="col"
                    className={cn(
                      headCell,
                      'border-b border-line text-right text-micro',
                      i === 0 && 'border-l',
                    )}
                  >
                    <span aria-hidden="true">{label}</span>
                    <span className="sr-only">
                      {subject.name} {label === 'T1' ? 'Test 1' : label === 'T2' ? 'Test 2' : label}
                    </span>
                  </th>
                )),
              )}
            </tr>
          ) : null}
        </thead>
        <tbody>
          {rows.map((student) => (
            <tr key={student.enrollmentId} className="group [&>td]:border-b [&>td]:border-line">
              <th
                scope="row"
                className={cn(
                  stickyName,
                  'z-10 border-b border-line bg-paper px-2.5 py-2 font-normal group-hover:bg-subtle',
                )}
              >
                <span className="block font-semibold sm:whitespace-nowrap">
                  {student.surname}, {student.otherNames}
                </span>
                <span className="block text-micro text-ink-600">{student.admissionNumber}</span>
              </th>
              {student.cells.map((cell, index) => {
                const key = subjects[index]?.subjectId ?? index;
                if (cell === null) {
                  return (
                    <td
                      key={key}
                      colSpan={span}
                      className={cn(components && 'border-l border-line')}
                    >
                      <NotOffered />
                    </td>
                  );
                }
                const failing = isFailing(cell, fail);
                if (!components || !cell.components) {
                  return <TotalCell key={key} cell={cell} failing={failing} />;
                }
                return (
                  <ComponentCells
                    key={key}
                    cell={cell}
                    scores={cell.components}
                    failing={failing}
                  />
                );
              })}
              <td className={cn(num, 'border-l border-line font-semibold')}>
                {student.totalObtained}
              </td>
              <td className={cn(num, 'border-l border-line')}>
                {student.average === null ? '—' : formatAverage(student.average)}
              </td>
              <td className={cn(num, 'border-l border-line font-semibold')}>
                {formatPosition(student.position)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          {footer(
            'Class average',
            (s) => (s.classAverage === null ? '—' : formatAverage(s.classAverage)),
            summary.classAverage === null ? '—' : formatAverage(summary.classAverage),
          )}
          {footer('Highest', (s) => (s.highest === null ? '—' : String(s.highest)))}
          {footer('Lowest', (s) => (s.lowest === null ? '—' : String(s.lowest)))}
        </tfoot>
      </table>
    </div>
  );
}

function ComponentCells({
  cell,
  scores,
  failing,
}: {
  cell: BroadsheetCell;
  scores: NonNullable<BroadsheetCell['components']>;
  failing: boolean;
}) {
  return (
    <>
      <td className={cn(num, 'border-l border-line text-ink-600')}>{score(scores.test1)}</td>
      <td className={cn(num, 'text-ink-600')}>{score(scores.test2)}</td>
      <td className={cn(num, 'text-ink-600')}>{score(scores.exam)}</td>
      <TotalCell cell={cell} failing={failing} />
    </>
  );
}
