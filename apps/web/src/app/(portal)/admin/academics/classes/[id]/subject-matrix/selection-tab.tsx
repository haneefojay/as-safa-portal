'use client';

import type { SubjectMatrix as Matrix, UpdateSubjectMatrixRequest } from '@asafa/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import Link from 'next/link';
import { EmptyState } from '@/components/empty-state';
import { ErrorState } from '@/components/error-state';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiClient } from '@/lib/api-client';
import { friendlyMessage } from '@/lib/error-messages';
import type { ClassContext } from '../class-detail';
import { classQueries } from '../queries';
import { SubjectMatrix } from './subject-matrix';

/** FE-2.3 Subject selection (SS only): which of the class's subjects each student offers. */
export function SelectionTab({ schoolClass, session, onDirtyChange }: ClassContext) {
  const queryClient = useQueryClient();
  const options = classQueries.matrix(schoolClass.id, session.id);
  const query = useQuery(options);

  async function save(payload: UpdateSubjectMatrixRequest) {
    const saved = await apiClient.put<Matrix>(`/classes/${schoolClass.id}/subject-matrix`, payload);
    queryClient.setQueryData(options.queryKey, saved);
    // Subject counts on the Students tab follow the choices.
    void queryClient.invalidateQueries({ queryKey: ['class-students', schoolClass.id] });
    return saved;
  }

  if (query.isPending) {
    return (
      <Card aria-busy="true" aria-label="Loading subject selection" className="grid gap-3 p-4">
        {[0, 1, 2, 3, 4].map((row) => (
          <Skeleton key={row} className="h-11 w-full" />
        ))}
      </Card>
    );
  }
  if (query.isError) {
    return (
      <ErrorState
        title="Could not load the subject selection."
        description={friendlyMessage(query.error)}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  }
  if (query.data.rows.length === 0) {
    return (
      <EmptyState
        icon={<Users />}
        title={`No students in ${schoolClass.name} for ${session.name} yet.`}
        description="Add students first, then tick their subjects here."
        action={
          <Button asChild variant="secondary">
            <Link href={`?tab=students&sessionId=${session.id}`}>Go to Students</Link>
          </Button>
        }
      />
    );
  }

  return <SubjectMatrix matrix={query.data} save={save} onDirtyChange={onDirtyChange} />;
}
