'use client';

import {
  CLASS_LEVEL_LABELS,
  type SchoolClass,
  type SessionSummary,
  isSubjectSelectionLevel,
} from '@asafa/shared';
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { Notice } from '@/components/notice';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useListParams } from '@/lib/use-list-params';
import { useUnsavedChanges } from '@/lib/use-unsaved-changes';
import { StudentsTab } from './students-tab';
import { SubjectGroupsTab } from './subject-groups-tab';
import { SelectionTab } from './subject-matrix/selection-tab';
import { SubjectsTab } from './subjects-tab';
import { TeachersTab } from './teachers-tab';

const TABS = [
  { value: 'subjects', label: 'Subjects', ssOnly: false },
  { value: 'students', label: 'Students', ssOnly: false },
  { value: 'teachers', label: 'Teachers', ssOnly: false },
  { value: 'groups', label: 'Subject groups', ssOnly: true },
  { value: 'selection', label: 'Subject selection', ssOnly: true },
] as const;
type Tab = (typeof TABS)[number]['value'];

export type ClassContext = {
  schoolClass: SchoolClass;
  isSs: boolean;
  session: SessionSummary;
  /** The session before this one (for "Copy from last session"), if any. */
  previousSession: SessionSummary | null;
  /** Report unsaved edits, so leaving the tab or page asks first. */
  onDirtyChange: (dirty: boolean) => void;
};

/**
 * FE-2.3: one class in one session. Tabs and session live in the URL (`?tab=`, `?sessionId=`),
 * so a refresh or a shared link opens the same view.
 */
export function ClassDetail({
  schoolClass,
  sessions,
  currentSessionId,
}: {
  schoolClass: SchoolClass;
  /** Newest first, as the API lists them. */
  sessions: SessionSummary[];
  currentSessionId: string | null;
}) {
  const { values, update } = useListParams(['tab', 'sessionId'] as const);
  const isSs = isSubjectSelectionLevel(schoolClass.level);
  const tabs = TABS.filter((tab) => isSs || !tab.ssOnly);
  const tab: Tab = tabs.some((t) => t.value === values.tab) ? (values.tab as Tab) : 'subjects';
  const sessionIndex = Math.max(
    0,
    sessions.findIndex((s) => s.id === (values.sessionId || currentSessionId)),
  );
  const session = sessions[sessionIndex];
  const previousSession = sessions[sessionIndex + 1] ?? null;

  const [dirty, setDirty] = React.useState(false);
  const { guard, dialog } = useUnsavedChanges(dirty, `your changes to ${schoolClass.name}`);

  function change(next: { tab?: Tab; sessionId?: string }) {
    guard(() => {
      setDirty(false);
      update(next);
    });
  }

  const header = (
    <PageHeader
      title={schoolClass.name}
      context={
        <Link
          href="/admin/academics/classes"
          className="inline-flex min-h-11 items-center gap-1 rounded-md hover:text-ink-900"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          Classes
        </Link>
      }
      description={
        <span className="inline-flex flex-wrap items-center gap-2">
          {CLASS_LEVEL_LABELS[schoolClass.level]}
          {schoolClass.isActive ? null : <Badge>Deactivated</Badge>}
        </span>
      }
      className="pb-4"
    />
  );

  if (!session) {
    return (
      <>
        {header}
        <Notice
          tone="warning"
          title="There is no session yet."
          action={<Link href="/admin/academics/sessions">Add a session</Link>}
        >
          A class’s subjects, students and teachers belong to a session.
        </Notice>
      </>
    );
  }

  const context: ClassContext = {
    schoolClass,
    isSs,
    session,
    previousSession,
    onDirtyChange: setDirty,
  };

  return (
    <>
      {header}
      <Tabs value={tab} onValueChange={(next) => change({ tab: next as Tab })}>
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-end sm:justify-between">
          <TabsList aria-label={`${schoolClass.name} sections`}>
            {tabs.map((item) => (
              <TabsTrigger key={item.value} value={item.value}>
                {item.label}
              </TabsTrigger>
            ))}
          </TabsList>
          <SessionPicker
            sessions={sessions}
            value={session.id}
            onChange={(sessionId) => change({ sessionId })}
          />
        </div>
        {/* Keyed by session: a new session starts from that session's data. */}
        <TabsContent value="subjects" key={`subjects-${session.id}`}>
          <SubjectsTab {...context} />
        </TabsContent>
        <TabsContent value="students" key={`students-${session.id}`}>
          <StudentsTab {...context} />
        </TabsContent>
        <TabsContent value="teachers" key={`teachers-${session.id}`}>
          <TeachersTab {...context} />
        </TabsContent>
        {isSs ? (
          <>
            <TabsContent value="groups" key={`groups-${session.id}`}>
              <SubjectGroupsTab {...context} />
            </TabsContent>
            <TabsContent value="selection" key={`selection-${session.id}`}>
              <SelectionTab {...context} />
            </TabsContent>
          </>
        ) : null}
      </Tabs>
      {dialog}
    </>
  );
}

function SessionPicker({
  sessions,
  value,
  onChange,
}: {
  sessions: SessionSummary[];
  value: string;
  onChange: (sessionId: string) => void;
}) {
  const id = React.useId();
  return (
    <div className="flex items-center gap-3">
      <Label htmlFor={id} className="text-small text-ink-600">
        Session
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
