'use client';

import type {
  PromotionClass as ClassData,
  SavePromotionDecisionsRequest,
  SavePromotionDecisionsResponse,
} from '@asafa/shared';
import { ChevronLeft, Users } from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { EmptyState } from '@/components/empty-state';
import { PageHeader } from '@/components/page-header';
import { apiClient } from '@/lib/api-client';
import { useUnsavedChanges } from '@/lib/use-unsaved-changes';
import { type ClassOption, PromotionClass } from './promotion-class';

/** FE-7.1 page body: header, then the decisions table wired to the BE-7.1 endpoints. */
export function PromotionClassScreen({
  data,
  classes,
  backHref,
}: {
  data: ClassData;
  classes: ClassOption[];
  backHref: string;
}) {
  const [dirty, setDirty] = React.useState(false);
  const { dialog } = useUnsavedChanges(dirty, `your decisions for ${data.className}`);
  const base = `/sessions/${data.sessionId}/promotion`;

  const reload = () => apiClient.get<ClassData>(base, { query: { classId: data.classId } });

  async function save(payload: SavePromotionDecisionsRequest) {
    await apiClient.put<SavePromotionDecisionsResponse>(base, payload);
    return reload();
  }

  function markAll(nextClassId: string) {
    return apiClient.post<ClassData>(`${base}/mark-all`, {
      classId: data.classId,
      outcome: 'PROMOTED',
      nextClassId,
    });
  }

  return (
    <>
      <PageHeader
        title={data.className}
        context={
          <Link
            href={backHref}
            className="inline-flex min-h-11 items-center gap-1 rounded-md hover:text-ink-900"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
            Promotion
          </Link>
        }
        description={`End of ${data.sessionName}: record what the school decided for each student.`}
        className="pb-4"
      />
      {data.students.length === 0 ? (
        <EmptyState
          icon={<Users />}
          title={`No active students in ${data.className} for ${data.sessionName}.`}
          description="There is nothing to decide for this class."
        />
      ) : (
        <PromotionClass
          data={data}
          classes={classes}
          save={save}
          markAll={markAll}
          onDirtyChange={setDirty}
        />
      )}
      {dialog}
    </>
  );
}
