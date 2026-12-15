'use client';

import {
  settingSchemas,
  type Settings,
  type SignatureStatus,
  type UpdateSettingsRequest,
} from '@asafa/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { SignaturePad } from '@/components/signature/signature-pad';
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
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { apiClient } from '@/lib/api-client';
import { friendlyMessage } from '@/lib/error-messages';
import {
  BANK_MAX_LENGTH,
  BANK_MAX_LINES,
  bankProblems,
  bankToSave,
  toBankLines,
} from './comment-bank';

type ToggleKey =
  | 'reportCard.showPosition'
  | 'reportCard.showClassAverage'
  | 'reportCard.showGrade'
  | 'reportCard.showPhoto';

const TOGGLES: { key: ToggleKey; label: string; helper: string }[] = [
  {
    key: 'reportCard.showPosition',
    label: 'Positions',
    helper: 'Position in class, and in each subject. For example, 3rd.',
  },
  {
    key: 'reportCard.showClassAverage',
    label: 'Class average for each subject',
    helper: 'The average total of the class in that subject.',
  },
  {
    key: 'reportCard.showGrade',
    label: 'Grades',
    helper: 'From the grade bands on the Grading tab, with the grade key under the subjects.',
  },
  {
    key: 'reportCard.showPhoto',
    label: 'Student photos',
    helper:
      'Beside the student’s details, on every report card, published ones and the parent page included. Students without a photo print as before. To hide one student’s photo, remove it on their profile.',
  },
];

/**
 * FE-4.5 Report card tab: what report cards show (saved on each switch), the head of school's
 * title and signature (report card template, Dec 2026), and the suggested comments teachers can
 * tap while writing (`comments.bank`).
 */
export function ReportCardSettings({
  settings,
  headSignature,
  onDirtyChange,
}: {
  settings: Settings;
  headSignature: SignatureStatus;
  onDirtyChange: (dirty: boolean) => void;
}) {
  return (
    <div className="grid gap-5">
      <ReportCardToggles settings={settings} />
      <HeadTitleCard saved={settings['reportCard.headTitle']} />
      <SignaturePad
        title={`${settings['reportCard.headTitle']}’s signature`}
        description="Printed under the head’s remark on every report card. Results cannot be published without it."
        savePath="/settings/head-signature"
        imagePath="/settings/head-signature/image"
        updatedAt={headSignature.updatedAt}
      />
      <CommentBankEditor saved={settings['comments.bank']} onDirtyChange={onDirtyChange} />
    </div>
  );
}

function ReportCardToggles({ settings }: { settings: Settings }) {
  const [values, setValues] = React.useState(
    () =>
      Object.fromEntries(TOGGLES.map((t) => [t.key, settings[t.key]])) as Record<
        ToggleKey,
        boolean
      >,
  );
  const router = useRouter();
  const [saving, setSaving] = React.useState<ToggleKey | null>(null);

  async function change(key: ToggleKey, checked: boolean) {
    setValues((current) => ({ ...current, [key]: checked }));
    setSaving(key);
    try {
      const body: UpdateSettingsRequest = { [key]: checked };
      const saved = await apiClient.patch<Settings>('/settings', body);
      setValues((current) => ({ ...current, [key]: saved[key] }));
      toast.success('Saved.');
      router.refresh();
    } catch (error) {
      setValues((current) => ({ ...current, [key]: !checked }));
      toast.error(friendlyMessage(error));
    } finally {
      setSaving(null);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div>
          <CardLabel>On the report card</CardLabel>
          <CardDescription>
            Changes show on report cards straight away. Published report cards keep what they were
            published with, except photos, which always follow this page.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="py-1 sm:py-1">
        <ul className="divide-y divide-line">
          {TOGGLES.map((toggle) => {
            const id = `toggle-${toggle.key}`;
            return (
              <li key={toggle.key} className="flex items-center justify-between gap-4 py-3.5">
                <div className="grid gap-0.5">
                  <label htmlFor={id} className="font-semibold text-ink-900">
                    {toggle.label}
                  </label>
                  <p id={`${id}-helper`} className="text-small text-ink-600">
                    {toggle.helper}
                  </p>
                </div>
                <Switch
                  id={id}
                  aria-describedby={`${id}-helper`}
                  checked={values[toggle.key]}
                  disabled={saving !== null}
                  onCheckedChange={(checked) => void change(toggle.key, checked)}
                />
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

/** The head of school's title on the card ("Head Teacher", "Principal"): one head for all levels. */
function HeadTitleCard({ saved }: { saved: string }) {
  const router = useRouter();
  const [value, setValue] = React.useState(saved);
  const [server, setServer] = React.useState(saved);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const inputId = React.useId();
  const errorId = `${inputId}-error`;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const parsed = settingSchemas['reportCard.headTitle'].safeParse(value);
    if (!parsed.success) {
      setError('Enter a title of up to 40 characters, such as Head Teacher.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const result = await apiClient.patch<Settings>('/settings', {
        'reportCard.headTitle': parsed.data,
      });
      setServer(result['reportCard.headTitle']);
      setValue(result['reportCard.headTitle']);
      toast.success('Title saved.');
      router.refresh();
    } catch (caught) {
      setError(friendlyMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <form noValidate onSubmit={(event) => void save(event)}>
        <CardHeader>
          <div>
            <CardLabel>Head of school</CardLabel>
            <CardDescription>
              The title above the head’s remark and signature, for example Head Teacher or
              Principal.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="grid gap-1.5">
          <label htmlFor={inputId} className="font-semibold text-ink-900">
            Title
          </label>
          <Input
            id={inputId}
            autoComplete="off"
            maxLength={40}
            value={value}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            onChange={(event) => setValue(event.target.value)}
            className="max-w-sm"
          />
          {error ? (
            <p id={errorId} role="alert" className="text-small font-semibold text-danger-600">
              {error}
            </p>
          ) : null}
        </CardContent>
        <CardFooter className="justify-end">
          <Button type="submit" variant="secondary" loading={saving} disabled={value === server}>
            Save title
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

function CommentBankEditor({
  saved,
  onDirtyChange,
}: {
  saved: string[];
  onDirtyChange: (dirty: boolean) => void;
}) {
  const router = useRouter();
  const [server, setServer] = React.useState(saved);
  const [lines, setLines] = React.useState(() => toBankLines(saved));
  const [saving, setSaving] = React.useState(false);
  const [showProblems, setShowProblems] = React.useState(false);
  const lastAdded = React.useRef<string | null>(null);

  const toSave = bankToSave(lines);
  const dirty = toSave.length !== server.length || toSave.some((line, i) => line !== server[i]);
  const problems = bankProblems(lines);
  const problemCount = Object.keys(problems).length;

  React.useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  function update(key: string, text: string) {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, text } : line)));
  }

  function add() {
    const [line] = toBankLines(['']);
    if (!line) return;
    lastAdded.current = line.key;
    setLines((current) => [...current, line]);
  }

  async function save() {
    if (problemCount > 0) {
      setShowProblems(true);
      return;
    }
    setSaving(true);
    try {
      const result = await apiClient.patch<Settings>('/settings', { 'comments.bank': toSave });
      setServer(result['comments.bank']);
      setLines(toBankLines(result['comments.bank']));
      setShowProblems(false);
      toast.success('Suggested comments saved.');
      router.refresh();
    } catch (error) {
      toast.error(friendlyMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div>
          <CardLabel>Suggested comments</CardLabel>
          <CardDescription>
            Teachers tap these to add them to a student’s comment. Up to {BANK_MAX_LINES}, each up
            to {BANK_MAX_LENGTH} characters.
          </CardDescription>
        </div>
        <p className="text-small text-ink-600 tabular-nums">
          {toSave.length} of {BANK_MAX_LINES}
        </p>
      </CardHeader>
      <CardContent>
        <ol className="grid gap-2.5">
          {lines.map((line, index) => {
            const problem = problems[line.key];
            const show = problem && (showProblems || line.text.trim().length > BANK_MAX_LENGTH);
            const errorId = `${line.key}-error`;
            return (
              <li key={line.key} className="grid gap-1">
                <div className="flex items-start gap-2">
                  <span className="w-6 shrink-0 pt-3 text-right text-small text-ink-600 tabular-nums">
                    {index + 1}.
                  </span>
                  {/* Grows with the text (field-sizing), so a long suggestion is all visible. */}
                  <Textarea
                    rows={1}
                    ref={(node) => {
                      if (node && lastAdded.current === line.key) {
                        lastAdded.current = null;
                        node.focus();
                      }
                    }}
                    aria-label={`Suggested comment ${index + 1}`}
                    aria-invalid={show ? true : undefined}
                    aria-describedby={show ? errorId : undefined}
                    value={line.text}
                    // One line each: Enter would otherwise put a line break in the suggestion.
                    onChange={(event) =>
                      update(line.key, event.target.value.replace(/\s*\n\s*/g, ' '))
                    }
                    className="min-h-12 w-0 min-w-0 flex-1 py-2.5"
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove suggested comment ${index + 1}`}
                    onClick={() => setLines((current) => current.filter((l) => l.key !== line.key))}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </div>
                {show ? (
                  <p id={errorId} className="ml-8 text-small font-semibold text-danger-600">
                    {problem}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ol>
        {lines.length === 0 ? (
          <p className="text-small text-ink-600">
            No suggestions. Teachers write every comment themselves.
          </p>
        ) : null}
        <Button
          variant="secondary"
          className="mt-3"
          disabled={lines.length >= BANK_MAX_LINES}
          onClick={add}
        >
          <Plus aria-hidden="true" />
          Add a suggestion
        </Button>
      </CardContent>
      <CardFooter className="justify-end">
        {showProblems && problemCount > 0 ? (
          <p role="alert" className="mr-auto text-small font-semibold text-danger-600">
            {problemCount === 1
              ? '1 suggestion needs fixing.'
              : `${problemCount} suggestions need fixing.`}
          </p>
        ) : null}
        <Button loading={saving} disabled={!dirty} onClick={() => void save()}>
          Save suggestions
        </Button>
      </CardFooter>
    </Card>
  );
}
