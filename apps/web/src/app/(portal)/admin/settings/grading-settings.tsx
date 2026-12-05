'use client';

import {
  CLASS_LEVELS,
  CLASS_LEVEL_LABELS,
  type ClassLevel,
  DEFAULT_GRADE_BANDS,
  GRADE_BANDS_MAX,
  type GradeBand,
  type GradeBandList,
  type GradeBandSet,
  MAX_TOTAL,
} from '@asafa/shared';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { Notice } from '@/components/notice';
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
import { cn } from '@/lib/utils';
import { BandBar } from './band-bar';
import { type BandDraft, checkBands, newBandKey, sameBands, toDrafts } from './bands';

type GradingSettingsProps = {
  list: GradeBandList;
  onDirtyChange: (dirty: boolean) => void;
  /** Asks before throwing away unsaved bands (the page's unsaved-changes guard). */
  guard: (action: () => void) => void;
};

function savedFor(saved: Record<string, GradeBand[]>, level: ClassLevel): GradeBand[] {
  return saved[level] ?? [...DEFAULT_GRADE_BANDS];
}

/**
 * FE-4.5 Grading tab: each class level's grade bands, edited as rows and drawn on a 0–100 bar
 * that shows gaps and overlaps. Checked with the shared `validateBands`; saved with
 * `PUT /grade-bands`, which replaces that level's bands.
 */
export function GradingSettings({ list, onDirtyChange, guard }: GradingSettingsProps) {
  const [saved, setSaved] = React.useState<Record<string, GradeBand[]>>(() =>
    Object.fromEntries(list.items.map((set) => [set.level, set.bands])),
  );
  const [level, setLevel] = React.useState<ClassLevel>(CLASS_LEVELS[0]);
  const [drafts, setDrafts] = React.useState(() => toDrafts(savedFor(saved, level)));
  const [showProblems, setShowProblems] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const router = useRouter();

  const current = savedFor(saved, level);
  const dirty = !sameBands(drafts, current);
  const check = checkBands(drafts);
  const isDefault = sameBands(drafts, DEFAULT_GRADE_BANDS);

  React.useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  function chooseLevel(next: ClassLevel) {
    guard(() => {
      setLevel(next);
      setDrafts(toDrafts(savedFor(saved, next)));
      setShowProblems(false);
    });
  }

  function update(key: string, field: keyof Omit<BandDraft, 'key'>, value: string) {
    setDrafts((rows) => rows.map((row) => (row.key === key ? { ...row, [field]: value } : row)));
  }

  async function save() {
    if (!check.bands) {
      setShowProblems(true);
      return;
    }
    setSaving(true);
    try {
      const result = await apiClient.put<GradeBandSet>('/grade-bands', {
        level,
        bands: check.bands,
      });
      setSaved((all) => ({ ...all, [result.level]: result.bands }));
      setDrafts(toDrafts(result.bands));
      setShowProblems(false);
      toast.success(`${CLASS_LEVEL_LABELS[level]} grades saved.`);
      router.refresh();
    } catch (error) {
      toast.error(friendlyMessage(error));
    } finally {
      setSaving(false);
    }
  }

  const levelId = 'grading-level';
  const rowProblems = Object.keys(check.rows).length;

  return (
    <Card>
      <CardHeader>
        <div>
          <CardLabel>Grade bands</CardLabel>
          <CardDescription>
            Each level has its own scale. Together the bands must cover 0 to {MAX_TOTAL} once.
            Published report cards keep the grades they were published with.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="grid gap-5">
        <div className="grid max-w-xs gap-1.5">
          <label htmlFor={levelId} className="text-small font-semibold text-ink-600">
            Class level
          </label>
          <Select value={level} onValueChange={(next) => chooseLevel(next as ClassLevel)}>
            <SelectTrigger id={levelId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CLASS_LEVELS.map((value) => (
                <SelectItem key={value} value={value}>
                  {CLASS_LEVEL_LABELS[value]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <BandBar drafts={drafts} />

        {check.overall.length > 0 ? (
          <Notice tone="warning" title="The bands do not cover every score yet.">
            <ul className="list-disc pl-5">
              {check.overall.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          </Notice>
        ) : null}

        <div className="grid gap-2">
          {/* Column labels for wider screens; each input also has its own label. */}
          <div
            aria-hidden="true"
            className="hidden grid-cols-[4.5rem_5rem_5rem_1fr_2.75rem] gap-2 text-small font-semibold text-ink-600 sm:grid"
          >
            <span>Grade</span>
            <span>From</span>
            <span>To</span>
            <span>Remark</span>
            <span />
          </div>
          <ol className="grid gap-3 sm:gap-2">
            {drafts.map((draft, index) => {
              const problem = check.rows[index];
              // A half-typed new row is not shouted at until it is filled in or Save is pressed.
              const filled = [draft.grade, draft.minScore, draft.maxScore, draft.remark].every(
                (text) => text.trim() !== '',
              );
              const show = problem !== undefined && (showProblems || filled);
              const name = draft.grade.trim() || `band ${index + 1}`;
              const errorId = `${draft.key}-error`;
              const described = show ? errorId : undefined;
              return (
                <li
                  key={draft.key}
                  className="grid gap-1 rounded-md border border-line p-3 sm:border-0 sm:p-0"
                >
                  <div className="grid grid-cols-[4.5rem_1fr_1fr_2.75rem] gap-2 sm:grid-cols-[4.5rem_5rem_5rem_1fr_2.75rem]">
                    <BandInput
                      label="Grade"
                      a11yLabel={`Grade, band ${index + 1}`}
                      value={draft.grade}
                      invalid={show}
                      describedBy={described}
                      onChange={(value) => update(draft.key, 'grade', value.toUpperCase())}
                      maxLength={3}
                    />
                    <BandInput
                      label="From"
                      a11yLabel={`Lowest total for ${name}`}
                      value={draft.minScore}
                      numeric
                      invalid={show}
                      describedBy={described}
                      onChange={(value) => update(draft.key, 'minScore', value)}
                    />
                    <BandInput
                      label="To"
                      a11yLabel={`Highest total for ${name}`}
                      value={draft.maxScore}
                      numeric
                      invalid={show}
                      describedBy={described}
                      onChange={(value) => update(draft.key, 'maxScore', value)}
                    />
                    <BandInput
                      label="Remark"
                      a11yLabel={`Remark for ${name}`}
                      value={draft.remark}
                      invalid={show}
                      describedBy={described}
                      onChange={(value) => update(draft.key, 'remark', value)}
                      className="col-span-4 row-start-2 sm:col-span-1 sm:row-start-auto"
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${name}`}
                      disabled={drafts.length === 1}
                      onClick={() => setDrafts((rows) => rows.filter((r) => r.key !== draft.key))}
                      className="col-start-4 row-start-1 self-end sm:col-start-auto sm:row-start-auto"
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </div>
                  {show ? (
                    <p id={errorId} className="text-small font-semibold text-danger-600">
                      {problem}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ol>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              disabled={drafts.length >= GRADE_BANDS_MAX}
              onClick={() =>
                setDrafts((rows) => [
                  ...rows,
                  { key: newBandKey(), minScore: '', maxScore: '', grade: '', remark: '' },
                ])
              }
            >
              <Plus aria-hidden="true" />
              Add a band
            </Button>
            <Button
              variant="ghost"
              disabled={isDefault}
              onClick={() => {
                setDrafts(toDrafts(DEFAULT_GRADE_BANDS));
                setShowProblems(false);
              }}
            >
              <RotateCcw aria-hidden="true" />
              Use the default scale
            </Button>
          </div>
        </div>
      </CardContent>
      <CardFooter className="justify-end">
        {showProblems && rowProblems > 0 ? (
          <p role="alert" className="mr-auto text-small font-semibold text-danger-600">
            {rowProblems === 1 ? '1 band needs fixing.' : `${rowProblems} bands need fixing.`}
          </p>
        ) : null}
        {dirty ? (
          <Button
            variant="secondary"
            onClick={() => {
              setDrafts(toDrafts(current));
              setShowProblems(false);
            }}
          >
            Discard changes
          </Button>
        ) : null}
        <Button loading={saving} disabled={!dirty} onClick={() => void save()}>
          Save {CLASS_LEVEL_LABELS[level]} grades
        </Button>
      </CardFooter>
    </Card>
  );
}

function BandInput({
  label,
  a11yLabel,
  value,
  numeric = false,
  invalid,
  describedBy,
  onChange,
  className,
  maxLength,
}: {
  label: string;
  a11yLabel: string;
  value: string;
  numeric?: boolean;
  invalid: boolean;
  describedBy: string | undefined;
  onChange: (value: string) => void;
  className?: string;
  maxLength?: number;
}) {
  return (
    <label className={cn('grid min-w-0 gap-1', className)}>
      <span className="text-small font-semibold text-ink-600 sm:sr-only">{label}</span>
      <Input
        aria-label={a11yLabel}
        aria-invalid={invalid ? true : undefined}
        aria-describedby={describedBy}
        value={value}
        inputMode={numeric ? 'numeric' : undefined}
        maxLength={maxLength}
        autoComplete="off"
        onChange={(event) => onChange(event.target.value)}
        className={cn(numeric && 'tabular-nums')}
      />
    </label>
  );
}
