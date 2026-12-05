'use client';

import type { SessionSummary } from '@asafa/shared';
import * as React from 'react';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

/** A compact "Session" select beside a page's tabs or filters; the current session is marked. */
export function SessionPicker({
  sessions,
  value,
  onChange,
  label = 'Session',
}: {
  sessions: SessionSummary[];
  value: string;
  onChange: (sessionId: string) => void;
  label?: string;
}) {
  const id = React.useId();
  return (
    <div className="flex items-center gap-3">
      <Label htmlFor={id} className="text-small text-ink-600">
        {label}
      </Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-44">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {sessions.map((session) => (
            <SelectItem key={session.id} value={session.id}>
              {session.name}
              {session.status === 'CURRENT' ? ' (current)' : ''}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
