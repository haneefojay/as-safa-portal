import type { GradeBandList, PublicSchool, Settings, SignatureStatus } from '@asafa/shared';
import { Settings as SettingsIcon } from 'lucide-react';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/page-header';
import { apiServer } from '@/lib/api-server';
import { SettingsTabs } from './settings-tabs';

export const metadata: Metadata = { title: 'Settings' };

/** FE-4.5: school details and logo, what report cards show, and grade bands (Admins). */
export default async function SettingsPage() {
  const [settings, bands, school, headSignature] = await Promise.all([
    apiServer<Settings>('/settings'),
    apiServer<GradeBandList>('/grade-bands'),
    apiServer<PublicSchool>('/public/school'),
    apiServer<SignatureStatus>('/settings/head-signature'),
  ]);
  return (
    <>
      <PageHeader
        title="Settings"
        icon={<SettingsIcon />}
        description="School details, what report cards show, grading, SMS and data export."
      />
      <div className="max-w-3xl">
        <SettingsTabs
          settings={settings}
          bands={bands}
          logoUrl={school.logoUrl}
          headSignature={headSignature}
        />
      </div>
    </>
  );
}
