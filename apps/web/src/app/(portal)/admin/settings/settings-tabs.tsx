'use client';

import type { GradeBandList, Settings, SignatureStatus } from '@asafa/shared';
import * as React from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useListParams } from '@/lib/use-list-params';
import { useUnsavedChanges } from '@/lib/use-unsaved-changes';
import { DataExport } from './data-export';
import { GradingSettings } from './grading-settings';
import { ReportCardSettings } from './report-card-settings';
import { SchoolSettings } from './school-settings';
import { SmsSettings } from './sms-settings';

const TABS = [
  { value: 'school', label: 'School' },
  { value: 'report-card', label: 'Report card' },
  { value: 'grading', label: 'Grading' },
  { value: 'sms', label: 'SMS' },
  { value: 'data-export', label: 'Data export' },
] as const;
type Tab = (typeof TABS)[number]['value'];

/** FE-4.5 (and FE-9.5's data export): the settings tabs, kept in the URL (`?tab=`) so a refresh opens the same one. */
export function SettingsTabs({
  settings,
  bands,
  logoUrl,
  headSignature,
}: {
  settings: Settings;
  bands: GradeBandList;
  logoUrl: string | null;
  headSignature: SignatureStatus;
}) {
  const { values, update } = useListParams(['tab'] as const);
  const tab: Tab = TABS.some((t) => t.value === values.tab) ? (values.tab as Tab) : 'school';
  const [dirty, setDirty] = React.useState(false);
  const { guard, dialog } = useUnsavedChanges(dirty);

  return (
    <>
      <Tabs
        value={tab}
        onValueChange={(next) =>
          guard(() => {
            setDirty(false);
            update({ tab: next === 'school' ? null : next });
          })
        }
      >
        <TabsList aria-label="Settings sections">
          {TABS.map((item) => (
            <TabsTrigger key={item.value} value={item.value}>
              {item.label}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="school">
          <SchoolSettings settings={settings} logoUrl={logoUrl} onDirtyChange={setDirty} />
        </TabsContent>
        <TabsContent value="report-card">
          <ReportCardSettings
            settings={settings}
            headSignature={headSignature}
            onDirtyChange={setDirty}
          />
        </TabsContent>
        <TabsContent value="grading">
          <GradingSettings list={bands} onDirtyChange={setDirty} guard={guard} />
        </TabsContent>
        <TabsContent value="sms">
          <SmsSettings settings={settings} onDirtyChange={setDirty} />
        </TabsContent>
        <TabsContent value="data-export">
          <DataExport />
        </TabsContent>
      </Tabs>
      {dialog}
    </>
  );
}
