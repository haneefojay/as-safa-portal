'use client';

import {
  PARENT_TOKEN_LENGTH,
  parentLinkUrl,
  type Settings,
  settingSchemas,
  type UpdateSettingsRequest,
} from '@asafa/shared';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { SmsCostPreview } from '@/components/sms-cost-preview';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardLabel,
} from '@/components/ui/card';
import { toast } from '@/components/ui/sonner';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { apiClient } from '@/lib/api-client';
import { friendlyMessage } from '@/lib/error-messages';

type TemplateKey = 'sms.resultsTemplate' | 'sms.resultsUpdatedTemplate';

const TEMPLATES: { key: TemplateKey; label: string; helper: string }[] = [
  {
    key: 'sms.resultsTemplate',
    label: 'When results are published',
    helper: 'The first text each parent gets for a term.',
  },
  {
    key: 'sms.resultsUpdatedTemplate',
    label: 'When results are corrected',
    helper: 'After a republish, to parents whose child’s results or position changed.',
  },
];

/**
 * The longest realistic values, so the preview shows the most a text can cost. A results text
 * is counted for each student's own first name; the API's publish preview uses the class's
 * longest name.
 */
const SAMPLE_FIRST_NAME = 'Oluwatobiloba';
const SAMPLE_TERM = 'Second Term';
const SAMPLE_TOKEN = 'x'.repeat(PARENT_TOKEN_LENGTH);

/** Fill the placeholders without cleaning, so the preview can say what will be replaced. */
export function fillTemplate(template: string, origin: string): string {
  return template
    .replaceAll('{firstName}', SAMPLE_FIRST_NAME)
    .replaceAll('{term}', SAMPLE_TERM)
    .replaceAll('{link}', parentLinkUrl(origin, SAMPLE_TOKEN));
}

const noop = () => () => {};

/** This site's origin in the browser; links in texts use the same domain (APP_ORIGIN). */
function useOrigin(): string {
  return React.useSyncExternalStore(
    noop,
    () => window.location.origin,
    () => 'https://asafa.example',
  );
}

/**
 * FE-6.1b SMS tab: the two results text templates with a live length and cost preview, and the
 * parent page's Admission Number check (Q19).
 */
export function SmsSettings({
  settings,
  onDirtyChange,
}: {
  settings: Settings;
  onDirtyChange: (dirty: boolean) => void;
}) {
  return (
    <div className="grid gap-5">
      <TemplatesEditor settings={settings} onDirtyChange={onDirtyChange} />
      <ParentPageCheck initial={settings['parentLink.requireAdmissionNumber']} />
    </div>
  );
}

function TemplatesEditor({
  settings,
  onDirtyChange,
}: {
  settings: Settings;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const router = useRouter();
  const origin = useOrigin();
  const initial = React.useMemo(
    () => ({
      'sms.resultsTemplate': settings['sms.resultsTemplate'],
      'sms.resultsUpdatedTemplate': settings['sms.resultsUpdatedTemplate'],
    }),
    [settings],
  );
  const [server, setServer] = React.useState(initial);
  const [values, setValues] = React.useState(initial);
  const [saving, setSaving] = React.useState(false);
  const [showErrors, setShowErrors] = React.useState(false);

  const dirty = TEMPLATES.some(({ key }) => values[key] !== server[key]);
  React.useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  const errors = Object.fromEntries(
    TEMPLATES.map(({ key }) => {
      const parsed = settingSchemas[key].safeParse(values[key]);
      return [key, parsed.success ? null : (parsed.error.issues[0]?.message ?? 'Check this text.')];
    }),
  ) as Record<TemplateKey, string | null>;
  const invalid = TEMPLATES.some(({ key }) => errors[key] !== null);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (invalid) {
      setShowErrors(true);
      return;
    }
    setSaving(true);
    try {
      const body: UpdateSettingsRequest = {
        'sms.resultsTemplate': values['sms.resultsTemplate'].trim(),
        'sms.resultsUpdatedTemplate': values['sms.resultsUpdatedTemplate'].trim(),
      };
      const saved = await apiClient.patch<Settings>('/settings', body);
      const next = {
        'sms.resultsTemplate': saved['sms.resultsTemplate'],
        'sms.resultsUpdatedTemplate': saved['sms.resultsUpdatedTemplate'],
      };
      setServer(next);
      setValues(next);
      setShowErrors(false);
      toast.success('Text messages saved.');
      router.refresh();
    } catch (error) {
      toast.error(friendlyMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <form onSubmit={(event) => void save(event)} noValidate>
        <CardHeader>
          <div>
            <CardLabel>Results texts</CardLabel>
            <CardDescription>
              What parents get when results are published. Use {'{firstName}'}, {'{term}'} and{' '}
              {'{link}'}; they are filled in for each student. One SMS unit is 160 characters.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="grid gap-6">
          {TEMPLATES.map(({ key, label, helper }) => {
            const id = `template-${key}`;
            const error = showErrors ? errors[key] : null;
            const noLink = !values[key].includes('{link}');
            return (
              <div key={key} className="grid gap-1.5">
                <label htmlFor={id} className="text-small font-semibold text-ink-600">
                  {label}
                </label>
                <Textarea
                  id={id}
                  rows={3}
                  maxLength={320}
                  value={values[key]}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={`${id}-helper${error ? ` ${id}-error` : ''}`}
                  onChange={(event) =>
                    setValues((current) => ({
                      ...current,
                      // One line: a line break would be sent as a character and cost space.
                      [key]: event.target.value.replace(/\s*\n\s*/g, ' '),
                    }))
                  }
                />
                <p id={`${id}-helper`} className="text-small text-ink-600">
                  {helper}
                </p>
                {error ? (
                  <p id={`${id}-error`} className="text-small font-semibold text-danger-600">
                    {error}
                  </p>
                ) : null}
                {noLink ? (
                  <p className="text-small font-semibold text-warning-600">
                    There is no {'{link}'}, so parents will not get a link to the results.
                  </p>
                ) : null}
                <div className="mt-1 grid gap-2 rounded-md bg-subtle p-3">
                  <p className="text-small text-ink-900">
                    <span className="font-semibold">Example: </span>
                    <span className="wrap-anywhere">{fillTemplate(values[key], origin)}</span>
                  </p>
                  <SmsCostPreview text={fillTemplate(values[key], origin)} />
                </div>
              </div>
            );
          })}
        </CardContent>
        <CardFooter className="justify-end gap-2">
          {dirty ? (
            <Button type="button" variant="secondary" onClick={() => setValues(server)}>
              Undo changes
            </Button>
          ) : null}
          <Button type="submit" loading={saving} disabled={!dirty}>
            Save texts
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

function ParentPageCheck({ initial }: { initial: boolean }) {
  const router = useRouter();
  const [checked, setChecked] = React.useState(initial);
  const [saving, setSaving] = React.useState(false);
  const id = 'toggle-parentLink.requireAdmissionNumber';

  async function change(next: boolean) {
    setChecked(next);
    setSaving(true);
    try {
      const saved = await apiClient.patch<Settings>('/settings', {
        'parentLink.requireAdmissionNumber': next,
      });
      setChecked(saved['parentLink.requireAdmissionNumber']);
      toast.success('Saved.');
      router.refresh();
    } catch (error) {
      setChecked(!next);
      toast.error(friendlyMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div>
          <CardLabel>Parent results page</CardLabel>
          <CardDescription>The page parents open from the results text.</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="py-1 sm:py-1">
        <div className="flex items-center justify-between gap-4 py-3.5">
          <div className="grid gap-0.5">
            <label htmlFor={id} className="font-semibold text-ink-900">
              Ask for the Admission Number
            </label>
            <p id={`${id}-helper`} className="text-small text-ink-600">
              Parents type their child’s Admission Number before the results show, so a forwarded
              text is not enough. Three wrong tries lock the link for 10 minutes.
            </p>
          </div>
          <Switch
            id={id}
            aria-describedby={`${id}-helper`}
            checked={checked}
            disabled={saving}
            onCheckedChange={(next) => void change(next)}
          />
        </div>
      </CardContent>
    </Card>
  );
}
