'use client';

import { CircleAlert } from 'lucide-react';
import { Slot } from 'radix-ui';
import * as React from 'react';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

type FieldContextValue = {
  controlId: string;
  helperId: string;
  errorId: string;
  hasHelper: boolean;
  hasError: boolean;
};

const FieldContext = React.createContext<FieldContextValue | null>(null);

export function useFormField(): FieldContextValue {
  const context = React.use(FieldContext);
  if (!context) throw new Error('useFormField must be used inside <FormField>.');
  return context;
}

type FormFieldProps = {
  label: React.ReactNode;
  /** Short help under the control, e.g. "Students: Admission Number." */
  helper?: React.ReactNode;
  /**
   * Error text; the control is marked invalid and the message is read with it. Forms must focus
   * the first invalid field on submit (asafa-ui), which is when screen readers hear it.
   */
  error?: string | undefined;
  /** Marks the label "(optional)". Required is the default, so it is not marked. */
  optional?: boolean;
  /** Use your own id (e.g. from react-hook-form); otherwise one is generated. */
  id?: string;
  className?: string;
  children: React.ReactNode;
};

/**
 * Label above, control, helper below, error under that (design system). Wrap the control in
 * <FormControl> so it gets the right id, aria-describedby and aria-invalid.
 */
export function FormField({
  label,
  helper,
  error,
  optional = false,
  id,
  className,
  children,
}: FormFieldProps) {
  const generated = React.useId();
  const controlId = id ?? `field-${generated}`;
  const value: FieldContextValue = {
    controlId,
    helperId: `${controlId}-helper`,
    errorId: `${controlId}-error`,
    hasHelper: helper !== undefined && helper !== null,
    hasError: Boolean(error),
  };

  return (
    <FieldContext value={value}>
      <div className={cn('grid gap-1.5', className)}>
        <Label htmlFor={controlId}>
          {label}
          {optional ? <span className="font-normal text-ink-600"> (optional)</span> : null}
        </Label>
        {children}
        {value.hasHelper ? (
          <p id={value.helperId} className="text-small text-ink-600">
            {helper}
          </p>
        ) : null}
        {error ? (
          <p id={value.errorId} className="flex items-start gap-1.5 text-small text-danger-600">
            <CircleAlert className="mt-px size-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </p>
        ) : null}
      </div>
    </FieldContext>
  );
}

/**
 * Passes the field's id and ARIA wiring to its single child control. An `aria-describedby` given
 * here (e.g. a password checklist) is added to the helper and error ids, not swapped for them.
 */
export function FormControl({
  'aria-describedby': extraDescribedBy,
  ...props
}: React.ComponentProps<typeof Slot.Root>) {
  const { controlId, helperId, errorId, hasHelper, hasError } = useFormField();
  const describedBy = [hasHelper ? helperId : null, extraDescribedBy, hasError ? errorId : null]
    .filter(Boolean)
    .join(' ');
  return (
    <Slot.Root
      id={controlId}
      aria-describedby={describedBy || undefined}
      aria-invalid={hasError || undefined}
      {...props}
    />
  );
}
