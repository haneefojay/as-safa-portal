'use client';

import type { ColumnDef, SortingState } from '@tanstack/react-table';
import { Download, MoreHorizontal, Pencil, Plus, RotateCcw, UserX, Users } from 'lucide-react';
import * as React from 'react';
import { Combobox, type ComboboxOption } from '@/components/combobox';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { DataTable } from '@/components/data-table';
import { DatePicker } from '@/components/date-picker';
import { EmptyState } from '@/components/empty-state';
import { ErrorState } from '@/components/error-state';
import { FormControl, FormField } from '@/components/form-field';
import { OneTimeSecret } from '@/components/one-time-secret';
import { PageHeader } from '@/components/page-header';
import { PhoneInput } from '@/components/phone-input';
import { STATUSES, StatusBadge } from '@/components/status-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogClose,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Toaster, toast } from '@/components/ui/sonner';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

type Student = {
  id: string;
  surname: string;
  firstName: string;
  admissionNumber: string;
  className: string;
  average: number;
  status: 'PUBLISHED' | 'READY' | 'INCOMPLETE';
};

const STUDENTS: Student[] = [
  {
    id: '1',
    surname: 'Bello',
    firstName: 'Aisha',
    admissionNumber: 'ASA/2026/0142',
    className: 'JSS2 A',
    average: 78.4,
    status: 'PUBLISHED',
  },
  {
    id: '2',
    surname: 'Okafor',
    firstName: 'Chinedu',
    admissionNumber: 'ASA/2026/0157',
    className: 'JSS2 A',
    average: 64.1,
    status: 'READY',
  },
  {
    id: '3',
    surname: 'Adeyemi',
    firstName: 'Toluwani',
    admissionNumber: 'ASA/2025/0093',
    className: 'JSS2 A',
    average: 71.9,
    status: 'READY',
  },
  {
    id: '4',
    surname: 'Ibrahim',
    firstName: 'Zainab',
    admissionNumber: 'ASA/2025/0101',
    className: 'JSS2 A',
    average: 55.0,
    status: 'INCOMPLETE',
  },
  {
    id: '5',
    surname: 'Eze',
    firstName: 'Chiamaka',
    admissionNumber: 'ASA/2024/0066',
    className: 'JSS2 A',
    average: 82.6,
    status: 'PUBLISHED',
  },
];

const CLASS_OPTIONS: ComboboxOption[] = [
  'Nursery 1',
  'Nursery 2',
  'Primary 1',
  'Primary 2',
  'Primary 3',
  'Primary 4',
  'Primary 5',
  'Primary 6',
  'JSS1 A',
  'JSS1 B',
  'JSS2 A',
  'JSS2 B',
  'JSS3 A',
  'SS1 Science',
  'SS1 Business',
  'SS2 Science',
  'SS3 Humanities',
].map((name) => ({ value: name, label: name }));

const TEACHER_OPTIONS: ComboboxOption[] = [
  {
    value: 't1',
    label: 'Mrs Funmilayo Ogunleye',
    description: 'Teacher ID TCH-014',
    keywords: ['TCH-014'],
  },
  {
    value: 't2',
    label: 'Mr Emeka Nwosu',
    description: 'Teacher ID TCH-022',
    keywords: ['TCH-022'],
  },
  {
    value: 't3',
    label: 'Mallam Sani Abubakar',
    description: 'Teacher ID TCH-031',
    keywords: ['TCH-031'],
  },
];

const columns: ColumnDef<Student, unknown>[] = [
  {
    id: 'name',
    accessorFn: (row) => `${row.surname}, ${row.firstName}`,
    header: 'Name',
    meta: { label: 'Name', primary: true },
    cell: ({ row }) => (
      <span className="font-semibold">
        {row.original.surname}, {row.original.firstName}
      </span>
    ),
  },
  {
    accessorKey: 'admissionNumber',
    header: 'Admission Number',
    meta: { label: 'Admission Number' },
    enableSorting: false,
  },
  { accessorKey: 'className', header: 'Class', meta: { label: 'Class' }, enableSorting: false },
  {
    accessorKey: 'average',
    header: 'Average',
    meta: { label: 'Average', align: 'right' },
    cell: ({ getValue }) => (getValue() as number).toFixed(1),
  },
  {
    accessorKey: 'status',
    header: 'Results',
    meta: { label: 'Results' },
    enableSorting: false,
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  },
];

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  const id = React.useId();
  return (
    <section aria-labelledby={id} className="border-t border-line pt-8">
      <h2 id={id} className="text-h2">
        {title}
      </h2>
      {description ? (
        <p className="mt-1 max-w-prose text-small text-ink-600">{description}</p>
      ) : null}
      <div className="mt-5">{children}</div>
    </section>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap items-center gap-3">{children}</div>;
}

function sortStudents(rows: Student[], sorting: SortingState): Student[] {
  const rule = sorting[0];
  if (!rule) return rows;
  const direction = rule.desc ? -1 : 1;
  return rows.toSorted((a, b) => {
    if (rule.id === 'average') return (a.average - b.average) * direction;
    return a.surname.localeCompare(b.surname) * direction;
  });
}

export function ComponentsShowcase() {
  const [phone, setPhone] = React.useState('+2348031234567');
  const [phoneError, setPhoneError] = React.useState<string>();
  const [dob, setDob] = React.useState('2013-04-18');
  const [className, setClassName] = React.useState<string | null>('JSS2 A');
  const [teacher, setTeacher] = React.useState<string | null>(null);
  const [term, setTerm] = React.useState('FIRST');
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [revokeOpen, setRevokeOpen] = React.useState(false);
  const [secretOpen, setSecretOpen] = React.useState(false);
  const [tableState, setTableState] = React.useState<'data' | 'loading' | 'empty' | 'error'>(
    'data',
  );
  const [sorting, setSorting] = React.useState<SortingState>([{ id: 'name', desc: false }]);
  const [page, setPage] = React.useState(1);
  const [saving, setSaving] = React.useState(false);

  const rows = tableState === 'data' ? sortStudents(STUDENTS, sorting) : [];

  return (
    <TooltipProvider delayDuration={300}>
      <main id="main" className="mx-auto grid max-w-[var(--content-max)] gap-10 px-4 py-8 lg:px-8">
        <PageHeader
          title="Components"
          description="Every base component in each state, with the sample data the portal will use. Check at 360, 768 and 1280 px."
          actions={
            <>
              <Button variant="secondary">
                <Download aria-hidden="true" />
                Export
              </Button>
              <Button>
                <Plus aria-hidden="true" />
                Add student
              </Button>
            </>
          }
        />

        <Section
          title="Buttons"
          description="One primary button per screen. Buttons say what happens."
        >
          <div className="grid gap-4">
            <Row>
              <Button>Publish results</Button>
              <Button variant="secondary">Download PDF</Button>
              <Button variant="ghost">Cancel</Button>
              <Button variant="destructive">Revoke access</Button>
              <Button variant="link">View audit log</Button>
            </Row>
            <Row>
              <Button
                loading={saving}
                onClick={() => {
                  setSaving(true);
                  window.setTimeout(() => setSaving(false), 1500);
                }}
              >
                Save scores
              </Button>
              <Button disabled>Publish results</Button>
              <Button size="sm" variant="secondary">
                <Pencil aria-hidden="true" />
                Edit
              </Button>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button size="icon" variant="ghost" aria-label="Reset password">
                    <RotateCcw aria-hidden="true" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Reset password</TooltipContent>
              </Tooltip>
            </Row>
          </div>
        </Section>

        <Section
          title="Form fields"
          description="Label above, helper below, error in red with an icon. Required is the default; optional fields say so."
        >
          <form
            className="grid max-w-3xl gap-5 sm:grid-cols-2"
            noValidate
            onSubmit={(event) => event.preventDefault()}
          >
            <FormField
              label="Login ID"
              helper="Students: Admission Number. Teachers: Teacher ID. Admins: username."
            >
              <FormControl>
                <Input autoComplete="username" defaultValue="ASA/2026/0142" />
              </FormControl>
            </FormField>
            <FormField label="Surname" error="Enter the student's surname.">
              <FormControl>
                <Input autoComplete="family-name" />
              </FormControl>
            </FormField>
            <FormField
              label="Parent's phone"
              helper="SMS with results go to this number."
              error={phoneError}
            >
              <FormControl>
                <PhoneInput
                  value={phone}
                  onValueChange={(e164, raw) => {
                    setPhone(e164 ?? '');
                    setPhoneError(
                      e164 || raw.trim() === ''
                        ? undefined
                        : 'Enter a Nigerian mobile number, for example 0803 123 4567.',
                    );
                  }}
                />
              </FormControl>
            </FormField>
            <FormField label="Date of birth" helper={dob ? `Stored as ${dob}` : 'DD/MM/YYYY'}>
              <FormControl>
                <DatePicker
                  value={dob}
                  onValueChange={(iso) => setDob(iso ?? '')}
                  fromYear={2000}
                  toYear={2026}
                />
              </FormControl>
            </FormField>
            <FormField label="Class">
              <FormControl>
                <Combobox
                  options={CLASS_OPTIONS}
                  value={className}
                  onValueChange={setClassName}
                  placeholder="Choose a class"
                  searchPlaceholder="Search classes"
                />
              </FormControl>
            </FormField>
            <FormField label="Subject teacher" optional>
              <FormControl>
                <Combobox
                  options={TEACHER_OPTIONS}
                  value={teacher}
                  onValueChange={setTeacher}
                  placeholder="Choose a teacher"
                  searchPlaceholder="Search by name or Teacher ID"
                />
              </FormControl>
            </FormField>
            <FormField label="Term">
              <Select value={term} onValueChange={setTerm}>
                <FormControl>
                  <SelectTrigger>
                    <SelectValue placeholder="Choose a term" />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  <SelectItem value="FIRST">First Term</SelectItem>
                  <SelectItem value="SECOND">Second Term</SelectItem>
                  <SelectItem value="THIRD">Third Term</SelectItem>
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Disabled field">
              <FormControl>
                <Input disabled defaultValue="2026/2027" />
              </FormControl>
            </FormField>
            <FormField
              label="Class teacher's comment"
              helper="Shown on the report card."
              className="sm:col-span-2"
            >
              <FormControl>
                <Textarea defaultValue="Aisha is attentive in class and works well with others. She should read more widely." />
              </FormControl>
            </FormField>
          </form>
        </Section>

        <Section title="Choices">
          <div className="grid max-w-3xl gap-8 sm:grid-cols-3">
            <fieldset className="grid gap-3">
              <legend className="mb-3 text-small font-semibold">SS2 subjects</legend>
              {['Physics', 'Chemistry', 'Agricultural Science', 'Fishery'].map((subject, index) => (
                <div key={subject} className="flex items-center gap-3">
                  <Checkbox
                    id={`subj-${index}`}
                    defaultChecked={index < 2}
                    disabled={index === 3}
                  />
                  <Label htmlFor={`subj-${index}`} className="font-normal">
                    {subject}
                  </Label>
                </div>
              ))}
            </fieldset>
            <fieldset>
              <legend className="mb-3 text-small font-semibold">End-of-session outcome</legend>
              <RadioGroup defaultValue="PROMOTED">
                {[
                  ['PROMOTED', 'Promote to JSS3 A'],
                  ['REPEAT', 'Repeat JSS2'],
                  ['WITHDRAWN', 'Withdrawn'],
                ].map(([value, label]) => (
                  <div key={value} className="flex items-center gap-3">
                    <RadioGroupItem id={`outcome-${value}`} value={value as string} />
                    <Label htmlFor={`outcome-${value}`} className="font-normal">
                      {label}
                    </Label>
                  </div>
                ))}
              </RadioGroup>
            </fieldset>
            <div className="grid content-start gap-4">
              <p className="text-small font-semibold">Report card settings</p>
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="positions" className="font-normal">
                  Show class position
                </Label>
                <Switch id="positions" defaultChecked />
              </div>
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="principal" className="font-normal">
                  Principal&apos;s comment
                </Label>
                <Switch id="principal" />
              </div>
            </div>
          </div>
        </Section>

        <Section
          title="Status and badges"
          description="Fixed colour, icon and word per status, so colour is never the only signal."
        >
          <Row>
            {STATUSES.map((status) => (
              <StatusBadge key={status} status={status} />
            ))}
          </Row>
          <div className="mt-3">
            <Row>
              <Badge>SS2 Science</Badge>
              <Badge tone="brand">Class teacher</Badge>
              <Badge tone="warning">Must change password</Badge>
              <Badge tone="danger">Revoked</Badge>
            </Row>
          </div>
        </Section>

        <Section title="Cards and tabs">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card aria-labelledby="card-title">
              <CardHeader>
                <div>
                  <CardTitle id="card-title">JSS2 A, Basic Science</CardTitle>
                  <CardDescription>Mrs Funmilayo Ogunleye, 38 students</CardDescription>
                </div>
                <StatusBadge status="INCOMPLETE" />
              </CardHeader>
              <CardContent>
                <p className="text-body text-ink-600">
                  <span className="font-semibold text-ink-900 tabular-nums">31 of 38</span> students
                  have all three scores entered.
                </p>
              </CardContent>
              <CardFooter>
                <Button size="sm">Enter scores</Button>
              </CardFooter>
            </Card>
            <Tabs defaultValue="profile">
              <TabsList>
                <TabsTrigger value="profile">Profile</TabsTrigger>
                <TabsTrigger value="results">Results</TabsTrigger>
                <TabsTrigger value="account">Account</TabsTrigger>
                <TabsTrigger value="history">History</TabsTrigger>
              </TabsList>
              <TabsContent value="profile">
                <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-body">
                  <dt className="text-ink-600">Admission Number</dt>
                  <dd>ASA/2026/0142</dd>
                  <dt className="text-ink-600">Class</dt>
                  <dd>JSS2 A</dd>
                  <dt className="text-ink-600">Parent&apos;s phone</dt>
                  <dd className="tabular-nums">0803 123 4567</dd>
                </dl>
              </TabsContent>
              <TabsContent value="results">
                <EmptyState
                  title="No published results yet."
                  description="Results appear here after the school publishes them."
                />
              </TabsContent>
              <TabsContent value="account">
                <p className="text-body text-ink-600">Last login 2 Dec 2026, 10:42.</p>
              </TabsContent>
              <TabsContent value="history">
                <p className="text-body text-ink-600">Enrolled in JSS1 A for 2025/2026.</p>
              </TabsContent>
            </Tabs>
          </div>
        </Section>

        <Section
          title="Dialogs, menus and toasts"
          description="Costly actions state the consequence with real numbers and ask for a deliberate confirmation."
        >
          <Row>
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="secondary">Edit term dates</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Edit First Term dates</DialogTitle>
                  <DialogDescription>These dates print on report cards.</DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField label="Starts">
                    <FormControl>
                      <DatePicker value="2026-09-14" onValueChange={() => undefined} />
                    </FormControl>
                  </FormField>
                  <FormField label="Ends">
                    <FormControl>
                      <DatePicker value="2026-12-18" onValueChange={() => undefined} />
                    </FormControl>
                  </FormField>
                </div>
                <DialogFooter>
                  <DialogClose asChild>
                    <Button variant="secondary">Cancel</Button>
                  </DialogClose>
                  <DialogClose asChild>
                    <Button>Save dates</Button>
                  </DialogClose>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <Button onClick={() => setConfirmOpen(true)}>Publish JSS2 A results</Button>
            <ConfirmDialog
              open={confirmOpen}
              onOpenChange={setConfirmOpen}
              title="Publish JSS2 A First Term results and text 38 parents?"
              description={
                <p>
                  Students can see their results straight away. Each parent gets one SMS with a
                  link, about <strong className="tabular-nums">38 units</strong>.
                </p>
              }
              confirmLabel="Publish and send 38 SMS"
              acknowledgement="I have checked the broadsheet for JSS2 A."
              onConfirm={async () => {
                await new Promise((resolve) => window.setTimeout(resolve, 1200));
                setConfirmOpen(false);
                toast.success('Published JSS2 A results', { description: '38 SMS queued.' });
              }}
            />

            <Button variant="destructive" onClick={() => setRevokeOpen(true)}>
              Revoke teacher
            </Button>
            <ConfirmDialog
              open={revokeOpen}
              onOpenChange={setRevokeOpen}
              title="Revoke Mr Emeka Nwosu's access?"
              description="He is logged out on every device straight away and cannot log in again. His past scores stay."
              confirmLabel="Revoke access"
              destructive
              typeToConfirm="Emeka Nwosu"
              onConfirm={() => {
                setRevokeOpen(false);
                toast('Access revoked for Mr Emeka Nwosu.');
              }}
            />

            <Button variant="secondary" onClick={() => setSecretOpen(true)}>
              Reset password
            </Button>
            <OneTimeSecret
              open={secretOpen}
              title="New password for Aisha Bello"
              description={
                <p>
                  Login ID <span className="font-semibold text-ink-900">ASA/2026/0142</span>. Give
                  this password to the student.
                </p>
              }
              secret="k7Pm4Q"
              onAcknowledge={() => setSecretOpen(false)}
            />

            <Sheet>
              <SheetTrigger asChild>
                <Button variant="secondary">Open sheet</Button>
              </SheetTrigger>
              <SheetContent>
                <SheetHeader>
                  <SheetTitle>Filter students</SheetTitle>
                  <SheetDescription>Narrow the list by class and status.</SheetDescription>
                </SheetHeader>
                <div className="grid gap-4 px-4">
                  <FormField label="Class">
                    <FormControl>
                      <Combobox
                        options={CLASS_OPTIONS}
                        value={className}
                        onValueChange={setClassName}
                      />
                    </FormControl>
                  </FormField>
                </div>
              </SheetContent>
            </Sheet>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="More actions for Aisha Bello">
                  <MoreHorizontal aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuLabel>Aisha Bello</DropdownMenuLabel>
                <DropdownMenuItem>
                  <Pencil aria-hidden="true" />
                  Edit details
                </DropdownMenuItem>
                <DropdownMenuItem>
                  <RotateCcw aria-hidden="true" />
                  Reset password
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem destructive>
                  <UserX aria-hidden="true" />
                  Deactivate account
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              variant="ghost"
              onClick={() =>
                toast.success('Scores saved', { description: 'JSS2 A, Basic Science, 10:42' })
              }
            >
              Show toast
            </Button>
            <Button
              variant="ghost"
              onClick={() => toast.error('Not saved. Check your connection and try again.')}
            >
              Show error toast
            </Button>
          </Row>
        </Section>

        <Section
          title="Loading, empty and error"
          description="Every data view has all four states."
        >
          <div className="grid gap-6 lg:grid-cols-3">
            <div
              className="grid content-start gap-3 rounded-md border border-line p-4"
              aria-label="Loading example"
            >
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-2/3" />
            </div>
            <EmptyState
              icon={<Users />}
              title="No students in JSS2 B yet."
              description="Add students one by one or import the class spreadsheet."
              action={<Button size="sm">Add student</Button>}
            />
            <ErrorState
              title="Could not load students."
              description="Check your connection, then try again."
              onRetry={() => undefined}
            />
          </div>
        </Section>

        <Section
          title="Data table"
          description="Sortable, server-paginated, sticky header. Below 640 px rows become cards."
        >
          <div className="mb-4">
            <Row>
              {(['data', 'loading', 'empty', 'error'] as const).map((state) => (
                <Button
                  key={state}
                  size="sm"
                  variant={tableState === state ? 'primary' : 'secondary'}
                  aria-pressed={tableState === state}
                  onClick={() => setTableState(state)}
                >
                  {state[0]?.toUpperCase()}
                  {state.slice(1)}
                </Button>
              ))}
            </Row>
          </div>
          <DataTable
            columns={columns}
            data={rows}
            getRowId={(row) => row.id}
            label="Students in JSS2 A"
            loading={tableState === 'loading'}
            sorting={sorting}
            onSortingChange={setSorting}
            onRowClick={(row) => toast(`Open ${row.firstName} ${row.surname}`)}
            pagination={{
              page,
              pageSize: 25,
              total: tableState === 'data' ? 38 : 0,
              noun: 'students',
            }}
            onPageChange={setPage}
            empty={
              <EmptyState
                title="No students in JSS2 A yet."
                action={<Button size="sm">Add student</Button>}
              />
            }
            error={
              tableState === 'error' ? (
                <ErrorState
                  title="Could not load students."
                  onRetry={() => setTableState('data')}
                />
              ) : undefined
            }
          />
        </Section>
      </main>
      <Toaster />
    </TooltipProvider>
  );
}
