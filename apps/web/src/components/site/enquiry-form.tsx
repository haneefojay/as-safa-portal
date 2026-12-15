'use client';

import {
  CLASS_LEVELS,
  CLASS_LEVEL_LABELS,
  type EnquiryCreate,
  type EnquiryCreateRequest,
  ENQUIRY_MESSAGE_MAX,
  ENQUIRY_RETENTION_MONTHS,
  enquiryCreateSchema,
  formatPhoneForDisplay,
} from '@asafa/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { CircleCheck } from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { FormAlert } from '@/components/form-alert';
import { FormControl, FormField } from '@/components/form-field';
import { PhoneInput } from '@/components/phone-input';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { apiClient, isApiError } from '@/lib/api-client';
import { applyApiErrors } from '@/lib/form-errors';
import { enquireButtonClasses } from './styles';

const FIELDS = ['parentName', 'phone', 'email', 'childName', 'classOfInterest', 'message'] as const;
/** Radix Select has no empty value: "not sure yet" travels as this and is sent as null. */
const NOT_SURE = 'NOT_SURE';

type Values = EnquiryCreateRequest;

/**
 * Admissions enquiry (FE-8.2, BE-8.2). Posts from the browser straight to the API, so the API's
 * per-visitor rate limit sees the visitor's own address. `phone` is the school's number for the
 * "too many enquiries" message.
 */
export function EnquiryForm({ phone }: { phone: string }) {
  const [sent, setSent] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const successRef = React.useRef<HTMLDivElement>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    setFocus,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<Values, unknown, EnquiryCreate>({
    resolver: zodResolver(enquiryCreateSchema),
    defaultValues: {
      parentName: '',
      phone: '',
      email: '',
      childName: '',
      classOfInterest: null,
      message: '',
      website: '',
    },
    mode: 'onTouched',
    // The first invalid field gets focus on submit (asafa-ui).
    shouldFocusError: true,
  });
  const messageLength = (useWatch({ control, name: 'message' }) ?? '').length;

  async function submit(values: EnquiryCreate) {
    setFormError(null);
    try {
      await apiClient.post('/public/enquiries', values);
      reset();
      setSent(true);
    } catch (error) {
      if (isApiError(error) && error.status === 429) {
        setFormError(
          `You have sent several enquiries in the last hour. Please call the school on ${formatPhoneForDisplay(phone)} instead.`,
        );
        return;
      }
      let first: (typeof FIELDS)[number] | null = null;
      setFormError(
        applyApiErrors(error, FIELDS, (field, text) => {
          setError(field, { message: text });
          first ??= field;
        }),
      );
      if (first) setFocus(first);
    }
  }

  React.useEffect(() => {
    if (sent) successRef.current?.focus();
  }, [sent]);

  if (sent) {
    return (
      <div
        ref={successRef}
        tabIndex={-1}
        role="status"
        className="grid justify-items-start gap-3 rounded-lg border border-success-600/30 bg-success-50 p-6 outline-none"
      >
        <CircleCheck className="size-6 text-success-600" aria-hidden="true" />
        <p className="text-h3 text-ink-900">Thank you. The school will contact you.</p>
        <p className="text-body text-ink-600">
          For anything urgent, call{' '}
          <a href={`tel:${phone}`} className="font-semibold text-brand-600 underline tabular-nums">
            {formatPhoneForDisplay(phone)}
          </a>
          .
        </p>
        <Button variant="secondary" onClick={() => setSent(false)}>
          Send another enquiry
        </Button>
      </div>
    );
  }

  return (
    <form
      noValidate
      aria-label="Admissions enquiry"
      className="grid gap-5"
      onSubmit={(event) => void handleSubmit(submit)(event)}
    >
      <FormAlert message={formError} />
      <div className="grid items-start gap-5 sm:grid-cols-2">
        <FormField label="Your name" error={errors.parentName?.message}>
          <FormControl>
            <Input autoComplete="name" autoCapitalize="words" {...register('parentName')} />
          </FormControl>
        </FormField>
        <Controller
          control={control}
          name="phone"
          render={({ field }) => (
            <FormField
              label="Phone number"
              helper="The school will call or text you on this number."
              error={errors.phone?.message}
            >
              <FormControl>
                <PhoneInput
                  ref={field.ref}
                  name={field.name}
                  autoComplete="tel"
                  value={field.value.startsWith('+') ? field.value : ''}
                  onValueChange={(e164, raw) => field.onChange(e164 ?? raw)}
                  onBlur={field.onBlur}
                />
              </FormControl>
            </FormField>
          )}
        />
        <FormField label="Email" optional error={errors.email?.message}>
          <FormControl>
            <Input
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              {...register('email')}
            />
          </FormControl>
        </FormField>
        <FormField label="Your child’s name" optional error={errors.childName?.message}>
          <FormControl>
            <Input autoComplete="off" autoCapitalize="words" {...register('childName')} />
          </FormControl>
        </FormField>
        <Controller
          control={control}
          name="classOfInterest"
          render={({ field }) => (
            <FormField
              label="Section"
              optional
              helper="The part of the school your child would join."
              error={errors.classOfInterest?.message}
              className="sm:col-span-2"
            >
              <Select
                name={field.name}
                value={field.value ?? NOT_SURE}
                onValueChange={(value) => field.onChange(value === NOT_SURE ? null : value)}
              >
                <FormControl>
                  <SelectTrigger ref={field.ref} onBlur={field.onBlur} className="sm:max-w-sm">
                    <SelectValue />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  <SelectItem value={NOT_SURE}>Not sure yet</SelectItem>
                  {CLASS_LEVELS.map((level) => (
                    <SelectItem key={level} value={level}>
                      {CLASS_LEVEL_LABELS[level]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
          )}
        />
      </div>
      <FormField
        label="Message"
        helper={
          <span className="tabular-nums" aria-live="polite">
            {messageLength.toLocaleString('en-NG')} of {ENQUIRY_MESSAGE_MAX.toLocaleString('en-NG')}{' '}
            characters
          </span>
        }
        error={errors.message?.message}
      >
        <FormControl>
          <Textarea
            rows={5}
            maxLength={ENQUIRY_MESSAGE_MAX}
            placeholder="For example: the class your child is in now, and when they would start."
            {...register('message')}
          />
        </FormControl>
      </FormField>

      {/* Honeypot (BE-8.2): off-screen and out of the tab order, so only bots fill it. */}
      <div aria-hidden="true" className="sr-only">
        <label htmlFor="enquiry-website">Website</label>
        <input
          id="enquiry-website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          {...register('website')}
        />
      </div>

      <p className="text-small text-ink-600">
        The school uses your details only to reply to this enquiry, and deletes them after{' '}
        {ENQUIRY_RETENTION_MONTHS} months. See the{' '}
        <Link href="/privacy" className="font-semibold text-brand-600 underline">
          privacy notice
        </Link>
        .
      </p>
      <div>
        <Button
          type="submit"
          size="lg"
          loading={isSubmitting}
          className={enquireButtonClasses('lg', 'w-full sm:w-auto')}
        >
          Send enquiry
        </Button>
      </div>
    </form>
  );
}
