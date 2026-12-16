'use client';

import {
  type ClassStudent,
  type Enrollment,
  type Paginated,
  type StudentListItem,
  isSubjectSelectionLevel,
} from '@asafa/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import {
  ArrowRightLeft,
  EllipsisVertical,
  GraduationCap,
  Layers,
  UserPlus,
  UserRound,
} from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { DataTable } from '@/components/data-table';
import { EmptyState } from '@/components/empty-state';
import { ErrorState } from '@/components/error-state';
import { FormAlert } from '@/components/form-alert';
import { FormControl, FormField } from '@/components/form-field';
import { SearchInput } from '@/components/search-input';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from '@/components/ui/sonner';
import { apiClient } from '@/lib/api-client';
import { friendlyMessage } from '@/lib/error-messages';
import { fullName, listName } from '@/lib/names';
import type { ClassContext } from './class-detail';
import { classQueries, pickerQueries } from './queries';

type StudentDialog =
  | { kind: 'add' }
  | { kind: 'move'; student: ClassStudent }
  | { kind: 'department'; student: ClassStudent }
  | null;

/** FE-2.3 Students tab: who is in the class this session; add, move, change department. */
export function StudentsTab({ schoolClass, isSs, session }: ClassContext) {
  const queryClient = useQueryClient();
  const query = useQuery(classQueries.students(schoolClass.id, session.id));
  const [dialog, setDialog] = React.useState<StudentDialog>(null);
  const everyone = query.data?.items ?? [];
  // Withdrawn (deactivated) students stay enrolled for the record but are listed apart.
  const students = everyone.filter((s) => s.studentStatus !== 'WITHDRAWN');
  const withdrawn = everyone.filter((s) => s.studentStatus === 'WITHDRAWN');

  async function changed(message: string) {
    setDialog(null);
    toast.success(message);
    // Lists of other classes and the matrix change too.
    await Promise.all(
      ['class-students', 'subject-matrix', 'students'].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] }),
      ),
    );
  }

  const columns = React.useMemo<ColumnDef<ClassStudent, unknown>[]>(() => {
    const list: ColumnDef<ClassStudent, unknown>[] = [
      {
        id: 'name',
        header: 'Name',
        meta: { primary: true },
        cell: ({ row }) => listName(row.original),
      },
      { accessorKey: 'admissionNumber', header: 'Admission Number' },
    ];
    if (isSs) {
      list.push(
        {
          accessorKey: 'departmentName',
          header: 'Department',
          cell: ({ row }) =>
            row.original.departmentName ?? <span className="text-warning-600">None</span>,
        },
        {
          accessorKey: 'subjectCount',
          header: 'Subjects',
          cell: ({ row }) => (
            <span className={row.original.subjectCount ? 'tabular-nums' : 'text-warning-600'}>
              {row.original.subjectCount ?? 0}
            </span>
          ),
        },
      );
    }
    list.push({
      id: 'actions',
      header: () => <span className="sr-only">Actions</span>,
      cell: ({ row }) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon">
              <EllipsisVertical aria-hidden="true" />
              <span className="sr-only">Actions for {fullName(row.original)}</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem asChild>
              <Link href={`/admin/students/${row.original.studentId}`}>
                <UserRound aria-hidden="true" />
                View profile
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setDialog({ kind: 'move', student: row.original })}>
              <ArrowRightLeft aria-hidden="true" />
              Move to another class
            </DropdownMenuItem>
            {isSs ? (
              <DropdownMenuItem
                onSelect={() => setDialog({ kind: 'department', student: row.original })}
              >
                <Layers aria-hidden="true" />
                Change department
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    });
    return list;
  }, [isSs]);

  const addButton = (
    <Button variant="secondary" onClick={() => setDialog({ kind: 'add' })}>
      <UserPlus aria-hidden="true" />
      Add a student
    </Button>
  );

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-body text-ink-600">
          {query.isSuccess ? (
            <>
              <span className="font-semibold text-ink-900 tabular-nums">{students.length}</span>{' '}
              {students.length === 1 ? 'student' : 'students'} in {session.name}
            </>
          ) : null}
        </p>
        {students.length > 0 ? addButton : null}
      </div>
      <DataTable
        label={`${schoolClass.name} students`}
        columns={columns}
        data={students}
        getRowId={(row) => row.enrollmentId}
        loading={query.isPending}
        error={
          query.isError ? (
            <ErrorState
              title="Could not load the students."
              description={friendlyMessage(query.error)}
              onRetry={() => void query.refetch()}
              retrying={query.isFetching}
            />
          ) : null
        }
        empty={
          <EmptyState
            icon={<GraduationCap />}
            title={`No students in ${schoolClass.name} for ${session.name}.`}
            description="New students are placed in a class when they are added. Add an existing student here."
            action={addButton}
          />
        }
      />

      {withdrawn.length > 0 ? (
        <details className="rounded-lg border border-line bg-paper text-small">
          <summary className="flex min-h-11 cursor-pointer items-center px-4 font-semibold text-ink-900">
            Withdrawn ({withdrawn.length})
          </summary>
          <div className="grid gap-2 px-4 pb-4">
            <p className="text-ink-600">
              Deactivated students. They are left off score sheets and the teacher&apos;s class
              list; their records are kept.
            </p>
            <ul className="divide-y divide-line">
              {withdrawn.map((student) => (
                <li
                  key={student.enrollmentId}
                  className="flex min-h-11 flex-wrap items-center justify-between gap-x-3"
                >
                  <Link
                    href={`/admin/students/${student.studentId}`}
                    className="font-semibold text-brand-600 hover:underline"
                  >
                    {listName(student)}
                  </Link>
                  <span className="text-ink-600 tabular-nums">{student.admissionNumber}</span>
                </li>
              ))}
            </ul>
          </div>
        </details>
      ) : null}

      <AddStudentDialog
        open={dialog?.kind === 'add'}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
        context={{ schoolClass, isSs, session }}
        enrolledIds={new Set(everyone.map((s) => s.studentId))}
        onDone={(name) => changed(`${name} added to ${schoolClass.name}.`)}
      />
      <MoveDialog
        dialog={dialog}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
        context={{ schoolClass, isSs, session }}
        onDone={changed}
      />
    </div>
  );
}

type Ctx = Pick<ClassContext, 'schoolClass' | 'isSs' | 'session'>;

function DepartmentSelect({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (id: string) => void;
  error?: string;
}) {
  const departments = useQuery(pickerQueries.departments());
  return (
    <FormField
      label="Department"
      helper="A label for Senior Secondary students. It does not decide their subjects."
      error={error}
    >
      <Select value={value} onValueChange={onChange} disabled={!departments.isSuccess}>
        <FormControl>
          <SelectTrigger>
            <SelectValue placeholder="Choose a department" />
          </SelectTrigger>
        </FormControl>
        <SelectContent>
          {(departments.data ?? []).map((item) => (
            <SelectItem key={item.id} value={item.id}>
              {item.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </FormField>
  );
}

function AddStudentDialog({
  open,
  onOpenChange,
  context,
  enrolledIds,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  context: Ctx;
  enrolledIds: Set<string>;
  onDone: (name: string) => Promise<void>;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a student to {context.schoolClass.name}</DialogTitle>
          <DialogDescription>
            For a student already on the portal who has no class in {context.session.name}. To move
            a student from another class, open that class.
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <AddStudentForm
            context={context}
            enrolledIds={enrolledIds}
            onDone={onDone}
            onCancel={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function AddStudentForm({
  context,
  enrolledIds,
  onDone,
  onCancel,
}: {
  context: Ctx;
  enrolledIds: Set<string>;
  onDone: (name: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [q, setQ] = React.useState('');
  const [studentId, setStudentId] = React.useState('');
  const [departmentId, setDepartmentId] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const results = useQuery({
    queryKey: ['students', 'pick', q, context.session.id],
    queryFn: ({ signal }) =>
      apiClient.get<Paginated<StudentListItem>>('/students', {
        signal,
        query: { q, status: 'ACTIVE', sessionId: context.session.id, pageSize: 10 },
      }),
    enabled: q.trim().length >= 2,
  });
  const chosen = results.data?.items.find((s) => s.id === studentId);
  const missingDepartment = context.isSs && !departmentId;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!chosen || missingDepartment) {
      setError(chosen ? 'Choose a department.' : 'Choose a student.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiClient.post<Enrollment>('/enrollments', {
        studentId: chosen.id,
        sessionId: context.session.id,
        classId: context.schoolClass.id,
        departmentId: context.isSs ? departmentId : null,
      });
      await onDone(fullName(chosen));
    } catch (caught) {
      setError(friendlyMessage(caught));
      setSaving(false);
    }
  }

  return (
    <form noValidate className="grid gap-5" onSubmit={(event) => void submit(event)}>
      <FormAlert message={error} />
      <SearchInput
        label="Search by name or Admission Number"
        placeholder="Search students"
        value={q}
        onSearch={(value) => {
          setQ(value);
          setStudentId('');
        }}
      />
      {q.trim().length < 2 ? (
        <p className="text-small text-ink-600">Type at least two letters.</p>
      ) : results.isPending ? (
        <p className="text-small text-ink-600" aria-live="polite">
          Searching…
        </p>
      ) : results.isError ? (
        <p className="text-small text-danger-600">{friendlyMessage(results.error)}</p>
      ) : results.data.items.length === 0 ? (
        <p className="text-small text-ink-600">No active student matches “{q}”.</p>
      ) : (
        <RadioGroup
          value={studentId}
          onValueChange={setStudentId}
          aria-label="Students found"
          className="grid gap-1"
        >
          {results.data.items.map((student) => {
            const enrolledHere = enrolledIds.has(student.id);
            const id = `pick-${student.id}`;
            return (
              <label
                key={student.id}
                htmlFor={id}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 hover:bg-subtle has-[button:disabled]:cursor-not-allowed has-[button:disabled]:opacity-60"
              >
                <RadioGroupItem id={id} value={student.id} disabled={enrolledHere} />
                <span className="grid">
                  <span className="font-semibold text-ink-900">{listName(student)}</span>
                  <span className="text-small text-ink-600">
                    {student.admissionNumber}
                    {enrolledHere
                      ? `, already in ${context.schoolClass.name}`
                      : student.className
                        ? `, in ${student.className}`
                        : ', no class this session'}
                  </span>
                </span>
              </label>
            );
          })}
        </RadioGroup>
      )}
      {context.isSs ? <DepartmentSelect value={departmentId} onChange={setDepartmentId} /> : null}
      <DialogFooter>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" loading={saving} disabled={!chosen}>
          Add to {context.schoolClass.name}
        </Button>
      </DialogFooter>
    </form>
  );
}

function MoveDialog({
  dialog,
  onOpenChange,
  context,
  onDone,
}: {
  dialog: StudentDialog;
  onOpenChange: (open: boolean) => void;
  context: Ctx;
  onDone: (message: string) => Promise<void>;
}) {
  const open = dialog?.kind === 'move' || dialog?.kind === 'department';
  const student = dialog && dialog.kind !== 'add' ? dialog.student : null;
  const departmentOnly = dialog?.kind === 'department';
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {student
              ? departmentOnly
                ? `Change ${fullName(student)}’s department`
                : `Move ${fullName(student)} to another class`
              : 'Move student'}
          </DialogTitle>
          <DialogDescription>
            {departmentOnly
              ? 'Their subjects stay as they are.'
              : `Within ${context.session.name}, and only before any scores are entered for them. Subjects the new class does not offer are dropped.`}
          </DialogDescription>
        </DialogHeader>
        {open && student ? (
          <MoveForm
            key={student.enrollmentId}
            student={student}
            context={context}
            departmentOnly={departmentOnly}
            onDone={onDone}
            onCancel={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function MoveForm({
  student,
  context,
  departmentOnly,
  onDone,
  onCancel,
}: {
  student: ClassStudent;
  context: Ctx;
  departmentOnly: boolean;
  onDone: (message: string) => Promise<void>;
  onCancel: () => void;
}) {
  const classes = useQuery(pickerQueries.classes());
  const [classId, setClassId] = React.useState(departmentOnly ? context.schoolClass.id : '');
  const [departmentId, setDepartmentId] = React.useState(student.departmentId ?? '');
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const target = classes.data?.find((item) => item.id === classId);
  const targetIsSs = departmentOnly
    ? context.isSs
    : target
      ? isSubjectSelectionLevel(target.level)
      : false;
  const name = fullName(student);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!departmentOnly && !target) return setError('Choose a class.');
    if (targetIsSs && !departmentId) return setError('Choose a department.');
    setSaving(true);
    setError(null);
    try {
      await apiClient.patch<Enrollment>(`/enrollments/${student.enrollmentId}`, {
        ...(departmentOnly ? {} : { classId }),
        ...(targetIsSs ? { departmentId } : {}),
      });
      await onDone(
        departmentOnly ? `${name}’s department changed.` : `${name} moved to ${target!.name}.`,
      );
    } catch (caught) {
      setError(friendlyMessage(caught));
      setSaving(false);
    }
  }

  return (
    <form noValidate className="grid gap-5" onSubmit={(event) => void submit(event)}>
      <FormAlert message={error} />
      {departmentOnly ? null : (
        <FormField label="New class">
          <Select value={classId} onValueChange={setClassId} disabled={!classes.isSuccess}>
            <FormControl>
              <SelectTrigger>
                <SelectValue
                  placeholder={classes.isPending ? 'Loading classes…' : 'Choose a class'}
                />
              </SelectTrigger>
            </FormControl>
            <SelectContent>
              {(classes.data ?? [])
                .filter((item) => item.id !== context.schoolClass.id)
                .toSorted((a, b) => a.sortOrder - b.sortOrder)
                .map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </FormField>
      )}
      {targetIsSs ? <DepartmentSelect value={departmentId} onChange={setDepartmentId} /> : null}
      <DialogFooter>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          {departmentOnly ? 'Save department' : target ? `Move to ${target.name}` : 'Move student'}
        </Button>
      </DialogFooter>
    </form>
  );
}
