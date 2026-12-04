'use client';

import {
  type CreateStudentRequest,
  NIGERIAN_STATES,
  type Student,
  ageOn,
  createStudentRequestSchema,
  isIsoDate,
  isSubjectSelectionLevel,
  todayInLagos,
} from '@asafa/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import * as React from 'react';
import { Controller, type Resolver, useForm, useWatch } from 'react-hook-form';
import type { z } from 'zod';
import { Combobox } from '@/components/combobox';
import { DatePicker } from '@/components/date-picker';
import { FormAlert } from '@/components/form-alert';
import { FormControl, FormField } from '@/components/form-field';
import { PhoneInput } from '@/components/phone-input';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import { Textarea } from '@/components/ui/textarea';
import type { ClassOptions } from '@/lib/class-options';
import { applyApiErrors } from '@/lib/form-errors';

export type StudentFormValues = z.input<typeof createStudentRequestSchema>;

/** Fields an Admin edits on the profile; the class changes through enrolment (FE-2). */
const PROFILE_FIELDS = [
  'firstName',
  'middleName',
  'lastName',
  'dateOfBirth',
  'studentNumber',
  'admissionNumber',
  'parentPhone',
  'homeAddress',
  'stateOfOrigin',
  'residency',
] as const;
const ALL_FIELDS = [...PROFILE_FIELDS, 'classId', 'departmentId'] as const;
type FieldName = (typeof ALL_FIELDS)[number];

const STATE_OPTIONS = NIGERIAN_STATES.map((state) => ({ value: state, label: state }));

/**
 * The shared schema checks `YYYY-MM-DD` for the API; people type DD/MM/YYYY, so say it their way.
 */
function dateMessage(value: string | undefined): string {
  return value ? 'Enter a real date as DD/MM/YYYY, e.g. 14/03/2014.' : 'Enter the date of birth.';
}

function useStudentResolver(
  mode: 'create' | 'edit',
  ssClassIds: Set<string>,
): Resolver<StudentFormValues, unknown, CreateStudentRequest> {
  return React.useMemo(() => {
    const schema =
      mode === 'create'
        ? createStudentRequestSchema.superRefine((value, ctx) => {
            if (ssClassIds.has(value.classId) && !value.departmentId) {
              ctx.addIssue({
                code: 'custom',
                path: ['departmentId'],
                message: 'Choose a department for an SS class.',
              });
            }
          })
        : // No class on the edit form; any valid id satisfies the schema and is never sent.
          createStudentRequestSchema;
    const base = zodResolver(schema);
    return async (values, context, options) => {
      const result = await base(values, context, options);
      const dob = result.errors.dateOfBirth;
      if (dob && !isIsoDate(values.dateOfBirth)) {
        dob.message = dateMessage(values.dateOfBirth);
      }
      return result;
    };
  }, [mode, ssClassIds]);
}

type StudentFormProps = {
  mode: 'create' | 'edit';
  options: ClassOptions;
  defaultValues: StudentFormValues;
  submitLabel: string;
  /** Receives the parsed values; throw an ApiError to show it on the form. */
  onSubmit: (values: CreateStudentRequest) => Promise<void>;
  onCancel?: () => void;
};

/** Brief §5.3 fields in four short sections; the class section only when creating. */
export function StudentForm({
  mode,
  options,
  defaultValues,
  submitLabel,
  onSubmit,
  onCancel,
}: StudentFormProps) {
  const ssClassIds = React.useMemo(
    () =>
      new Set(
        options.classes
          .filter((item) => isSubjectSelectionLevel(item.level))
          .map((item) => item.id),
      ),
    [options.classes],
  );
  const resolver = useStudentResolver(mode, ssClassIds);
  const [formError, setFormError] = React.useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    setError,
    setFocus,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<StudentFormValues, unknown, CreateStudentRequest>({
    resolver,
    defaultValues,
    mode: 'onTouched',
  });

  const [classId, dateOfBirth] = useWatch({ control, name: ['classId', 'dateOfBirth'] });
  const needsDepartment = ssClassIds.has(classId);
  const age =
    dateOfBirth && isIsoDate(dateOfBirth) && dateOfBirth <= todayInLagos()
      ? ageOn(dateOfBirth, todayInLagos())
      : null;

  async function submit(values: CreateStudentRequest) {
    setFormError(null);
    try {
      await onSubmit(values);
    } catch (error) {
      let first: FieldName | null = null;
      const message = applyApiErrors(error, ALL_FIELDS, (field, text) => {
        setError(field, { message: text });
        first ??= field;
      });
      if (first) setFocus(first);
      setFormError(message);
    }
  }

  return (
    <form noValidate className="grid gap-4" onSubmit={(event) => void handleSubmit(submit)(event)}>
      <FormAlert message={formError} />

      <Section title="Personal details">
        <FormField label="First name" error={errors.firstName?.message}>
          <FormControl>
            <Input autoComplete="off" autoCapitalize="words" {...register('firstName')} />
          </FormControl>
        </FormField>
        <FormField label="Middle name" optional error={errors.middleName?.message}>
          <FormControl>
            <Input autoComplete="off" autoCapitalize="words" {...register('middleName')} />
          </FormControl>
        </FormField>
        <FormField label="Surname" error={errors.lastName?.message}>
          <FormControl>
            <Input autoComplete="off" autoCapitalize="words" {...register('lastName')} />
          </FormControl>
        </FormField>
        <Controller
          control={control}
          name="dateOfBirth"
          render={({ field }) => (
            <FormField
              label="Date of birth"
              helper={age === null ? undefined : `Age ${age}`}
              error={errors.dateOfBirth?.message}
            >
              <FormControl>
                <DatePicker
                  ref={field.ref}
                  name={field.name}
                  value={isIsoDate(field.value) ? field.value : ''}
                  onValueChange={(iso, raw) => field.onChange(iso ?? raw)}
                  onBlur={field.onBlur}
                  fromYear={new Date().getFullYear() - 25}
                  toYear={new Date().getFullYear()}
                />
              </FormControl>
            </FormField>
          )}
        />
      </Section>

      <Section title="School identifiers">
        <FormField
          label="Admission Number"
          helper="The student logs in with this."
          error={errors.admissionNumber?.message}
        >
          <FormControl>
            <Input
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              {...register('admissionNumber')}
            />
          </FormControl>
        </FormField>
        <FormField label="Student ID" error={errors.studentNumber?.message}>
          <FormControl>
            <Input
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              {...register('studentNumber')}
            />
          </FormControl>
        </FormField>
      </Section>

      {mode === 'create' ? (
        <Section title="Class this session">
          <Controller
            control={control}
            name="classId"
            render={({ field }) => (
              <FormField label="Class" error={errors.classId?.message}>
                <FormControl>
                  <Combobox
                    ref={field.ref}
                    options={options.classes.map((item) => ({
                      value: item.id,
                      label: item.name,
                    }))}
                    value={field.value || null}
                    onValueChange={(value) => {
                      field.onChange(value ?? '');
                      if (!value || !ssClassIds.has(value)) setValue('departmentId', null);
                    }}
                    onBlur={field.onBlur}
                    placeholder="Choose a class"
                    searchPlaceholder="Search classes"
                  />
                </FormControl>
              </FormField>
            )}
          />
          {needsDepartment ? (
            <Controller
              control={control}
              name="departmentId"
              render={({ field }) => (
                <FormField label="Department" error={errors.departmentId?.message}>
                  <Select value={field.value ?? ''} onValueChange={field.onChange}>
                    <FormControl>
                      <SelectTrigger ref={field.ref} onBlur={field.onBlur}>
                        <SelectValue placeholder="Choose a department" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {options.departments.map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormField>
              )}
            />
          ) : null}
        </Section>
      ) : null}

      <Section title="Contact and home">
        <Controller
          control={control}
          name="parentPhone"
          render={({ field }) => (
            <FormField
              label="Parent's phone number"
              helper="Results links are texted to this number."
              error={errors.parentPhone?.message}
            >
              <FormControl>
                <PhoneInput
                  ref={field.ref}
                  name={field.name}
                  value={field.value.startsWith('+') ? field.value : ''}
                  onValueChange={(e164, raw) => field.onChange(e164 ?? raw)}
                  onBlur={field.onBlur}
                />
              </FormControl>
            </FormField>
          )}
        />
        <Controller
          control={control}
          name="stateOfOrigin"
          render={({ field }) => (
            <FormField label="State of origin" error={errors.stateOfOrigin?.message}>
              <FormControl>
                <Combobox
                  ref={field.ref}
                  options={STATE_OPTIONS}
                  value={field.value || null}
                  onValueChange={(value) => field.onChange(value ?? '')}
                  onBlur={field.onBlur}
                  placeholder="Choose a state"
                  searchPlaceholder="Search states"
                />
              </FormControl>
            </FormField>
          )}
        />
        <FormField
          label="Home address"
          error={errors.homeAddress?.message}
          className="sm:col-span-2"
        >
          <FormControl>
            <Textarea rows={2} autoComplete="off" {...register('homeAddress')} />
          </FormControl>
        </FormField>
        <Controller
          control={control}
          name="residency"
          render={({ field }) => (
            <fieldset className="grid gap-2 sm:col-span-2">
              <legend className="mb-1.5 text-small font-semibold text-ink-600">Residency</legend>
              <RadioGroup
                value={field.value ?? 'DAY'}
                onValueChange={field.onChange}
                className="flex flex-wrap gap-x-8 gap-y-3"
              >
                {(
                  [
                    ['DAY', 'Day student'],
                    ['BOARDING', 'Boarding'],
                  ] as const
                ).map(([value, label]) => (
                  <div key={value} className="flex min-h-11 items-center gap-3">
                    <RadioGroupItem id={`residency-${value}`} value={value} />
                    <Label htmlFor={`residency-${value}`} className="font-normal text-ink-900">
                      {label}
                    </Label>
                  </div>
                ))}
              </RadioGroup>
            </fieldset>
          )}
        />
      </Section>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {onCancel ? (
          <Button type="button" variant="secondary" onClick={onCancel} disabled={isSubmitting}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" size="lg" loading={isSubmitting}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const id = React.useId();
  return (
    <Card aria-labelledby={id}>
      <CardHeader>
        <CardTitle id={id}>{title}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-5 sm:grid-cols-2">{children}</CardContent>
    </Card>
  );
}

/** Form values for a new student: empty, Day by default. */
export const EMPTY_STUDENT: StudentFormValues = {
  firstName: '',
  middleName: '',
  lastName: '',
  dateOfBirth: '',
  studentNumber: '',
  admissionNumber: '',
  parentPhone: '',
  homeAddress: '',
  stateOfOrigin: '' as StudentFormValues['stateOfOrigin'],
  residency: 'DAY',
  classId: '',
  departmentId: null,
};

/** Form values from a saved student (edit). The class fields are placeholders, never sent. */
export function studentToFormValues(student: Student): StudentFormValues {
  return {
    firstName: student.firstName,
    middleName: student.middleName ?? '',
    lastName: student.lastName,
    dateOfBirth: student.dateOfBirth,
    studentNumber: student.studentNumber,
    admissionNumber: student.admissionNumber,
    parentPhone: student.parentPhone,
    homeAddress: student.homeAddress,
    stateOfOrigin: student.stateOfOrigin as StudentFormValues['stateOfOrigin'],
    residency: student.residency,
    classId: student.currentEnrollment?.classId ?? '00000000-0000-4000-8000-000000000000',
    departmentId: null,
  };
}

/** Only the profile fields that changed, for `PATCH /students/:id`. */
export function changedProfileFields(
  before: Student,
  after: CreateStudentRequest,
): Partial<Record<(typeof PROFILE_FIELDS)[number], unknown>> {
  const changes: Partial<Record<(typeof PROFILE_FIELDS)[number], unknown>> = {};
  for (const field of PROFILE_FIELDS) {
    const previous = before[field] ?? null;
    const next = after[field] ?? null;
    if (previous !== next) changes[field] = next;
  }
  return changes;
}
