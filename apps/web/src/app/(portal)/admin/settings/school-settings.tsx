'use client';

import { type Settings, type UpdateSettingsRequest, settingSchemas } from '@asafa/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { ImageUp } from 'lucide-react';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { FormAlert } from '@/components/form-alert';
import { FormControl, FormField } from '@/components/form-field';
import { PhoneInput } from '@/components/phone-input';
import { Crest } from '@/components/shells/crest';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardLabel,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/sonner';
import { Textarea } from '@/components/ui/textarea';
import { apiClient, isApiError } from '@/lib/api-client';
import { friendlyMessage } from '@/lib/error-messages';
import { uploadWithProgress } from '@/lib/upload';

const schoolFormSchema = z.object({
  name: settingSchemas['school.name'],
  tagline: z.string().trim().max(120, 'Keep the tagline under 120 characters.'),
  motto: z.string().trim().max(160, 'Keep the motto under 160 characters.'),
  address: settingSchemas['school.address'],
  /** E.164, empty, or what was typed when it is not a valid number. */
  phone: z
    .string()
    .refine(
      (value) => value === '' || value.startsWith('+234'),
      'Enter a mobile number, such as 0803 123 4567.',
    ),
});
type SchoolForm = z.infer<typeof schoolFormSchema>;
type Field = keyof SchoolForm;

/** Form fields → setting keys (the keys have dots, which react-hook-form reads as nesting). */
const KEY_OF: Record<
  Field,
  'school.name' | 'school.tagline' | 'school.motto' | 'school.address' | 'school.phone'
> = {
  name: 'school.name',
  tagline: 'school.tagline',
  motto: 'school.motto',
  address: 'school.address',
  phone: 'school.phone',
};
const FIELDS = Object.keys(KEY_OF) as Field[];

function toForm(settings: Settings): SchoolForm {
  return {
    name: settings['school.name'],
    tagline: settings['school.tagline'] ?? '',
    motto: settings['school.motto'] ?? '',
    address: settings['school.address'],
    phone: settings['school.phone'] ?? '',
  };
}

/**
 * FE-4.5 School tab: name, motto, address and phone as shown on report cards and the login page,
 * and the logo. Saved with `PATCH /settings`; only Admins reach this page.
 */
export function SchoolSettings({
  settings,
  logoUrl,
  onDirtyChange,
}: {
  settings: Settings;
  logoUrl: string | null;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const router = useRouter();
  const [formError, setFormError] = React.useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    setFocus,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<SchoolForm>({
    resolver: zodResolver(schoolFormSchema),
    defaultValues: toForm(settings),
    mode: 'onTouched',
  });

  React.useEffect(() => onDirtyChange(isDirty), [isDirty, onDirtyChange]);

  async function submit(values: SchoolForm) {
    setFormError(null);
    const body: UpdateSettingsRequest = {
      'school.name': values.name,
      'school.tagline': values.tagline === '' ? null : values.tagline,
      'school.motto': values.motto === '' ? null : values.motto,
      'school.address': values.address,
      'school.phone': values.phone === '' ? null : values.phone,
    };
    try {
      const saved = await apiClient.patch<Settings>('/settings', body);
      reset(toForm(saved));
      toast.success('School details saved.');
      // Tabs unmount when hidden: refresh the page's data so coming back shows what was saved.
      router.refresh();
    } catch (error) {
      // API error paths use the setting key ("school.name"); the form uses the short name.
      let first: Field | null = null;
      let placed = 0;
      const details = isApiError(error) ? error.details : [];
      for (const detail of details) {
        const field = FIELDS.find((f) => KEY_OF[f] === detail.path[0]);
        if (!field) continue;
        setError(field, { message: detail.message });
        first ??= field;
        placed += 1;
      }
      setFormError(placed > 0 && placed === details.length ? null : friendlyMessage(error));
      if (first) setFocus(first);
    }
  }

  return (
    <div className="grid gap-5">
      <Card>
        <form noValidate onSubmit={(event) => void handleSubmit(submit)(event)}>
          <CardHeader>
            <div>
              <CardLabel>School details</CardLabel>
              <CardDescription>Shown on report cards and the login page.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="grid gap-5">
            <FormAlert message={formError} />
            <FormField label="School name" error={errors.name?.message}>
              <FormControl>
                <Input autoComplete="organization" {...register('name')} />
              </FormControl>
            </FormField>
            <FormField
              label="Tagline"
              optional
              helper="A short line under the school name on report cards."
              error={errors.tagline?.message}
            >
              <FormControl>
                <Input autoComplete="off" {...register('tagline')} />
              </FormControl>
            </FormField>
            <FormField label="Motto" optional error={errors.motto?.message}>
              <FormControl>
                <Input autoComplete="off" {...register('motto')} />
              </FormControl>
            </FormField>
            <FormField
              label="Address"
              helper="As it should appear under the school name."
              error={errors.address?.message}
            >
              <FormControl>
                <Textarea rows={2} autoComplete="street-address" {...register('address')} />
              </FormControl>
            </FormField>
            <Controller
              control={control}
              name="phone"
              render={({ field }) => (
                <FormField label="Phone number" optional error={errors.phone?.message}>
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
          </CardContent>
          <CardFooter className="justify-end">
            <Button type="submit" loading={isSubmitting} disabled={!isDirty}>
              Save school details
            </Button>
          </CardFooter>
        </form>
      </Card>

      <LogoCard initialUrl={logoUrl} />
    </div>
  );
}

const LOGO_TYPES = ['image/png', 'image/jpeg'] as const;
const MAX_LOGO_BYTES = 2 * 1024 * 1024;

/** What is wrong with the chosen logo, or null. The API checks again. */
export function logoProblem(file: { type: string; size: number }): string | null {
  if (!(LOGO_TYPES as readonly string[]).includes(file.type)) return 'Choose a PNG or JPEG image.';
  if (file.size > MAX_LOGO_BYTES) {
    return `This image is ${(file.size / (1024 * 1024)).toFixed(1)} MB. Choose one under 2 MB.`;
  }
  return null;
}

function LogoCard({ initialUrl }: { initialUrl: string | null }) {
  const router = useRouter();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [url, setUrl] = React.useState(initialUrl);
  const [progress, setProgress] = React.useState<number | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function upload(file: File) {
    const problem = logoProblem(file);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setProgress(0);
    const body = new FormData();
    body.append('logo', file);
    try {
      const school = await uploadWithProgress<{ logoUrl: string | null }>(
        'PUT',
        '/settings/logo',
        body,
        setProgress,
      );
      setUrl(school.logoUrl);
      toast.success('Logo saved.');
      router.refresh();
    } catch (caught) {
      setError(friendlyMessage(caught));
    } finally {
      setProgress(null);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div>
          <CardLabel>Logo</CardLabel>
          <CardDescription>
            On report cards, the login page and the portal header. Until one is uploaded, the crest
            is used.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-5">
        <div className="relative flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-subtle p-2">
          {url ? (
            // A small public file served by the API; next/image adds nothing at 96 px.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt="School logo" className="size-full object-contain" />
          ) : (
            <Crest className="h-16" title="Built-in crest" />
          )}
          {progress !== null ? (
            <span className="absolute inset-x-0 bottom-0 h-1.5 bg-line" aria-hidden="true">
              <span
                className="block h-full bg-brand-600 transition-[width] duration-150"
                style={{ width: `${Math.round(progress * 100)}%` }}
              />
            </span>
          ) : null}
        </div>
        <div className="grid gap-2">
          <input
            ref={inputRef}
            type="file"
            accept={LOGO_TYPES.join(',')}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void upload(file);
            }}
          />
          <Button
            variant="secondary"
            loading={progress !== null}
            onClick={() => inputRef.current?.click()}
            className="w-fit"
          >
            <ImageUp aria-hidden="true" />
            {url ? 'Change logo' : 'Upload logo'}
          </Button>
          <p className="text-small text-ink-600">
            PNG or JPEG, under 2 MB. A square image works best.
          </p>
          {error ? (
            <p role="alert" className="text-small font-semibold text-danger-600">
              {error}
            </p>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
