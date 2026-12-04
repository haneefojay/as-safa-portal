import type { ClassSubjectList, SchoolClass, TeachingAssignment } from '@asafa/shared';
import { queryOptions } from '@tanstack/react-query';
import { apiClient } from './api-client';
import { type ClassOffering, bySchoolOrder } from './assignment-grid';
import { fetchAll } from './fetch-all';

/**
 * Every active class with the subjects it offers in a session. There is no single endpoint for
 * this, so it is one request per class in parallel (Q2: under 50 classes).
 */
export const classOfferingsQuery = (sessionId: string) =>
  queryOptions({
    queryKey: ['class-offerings', sessionId],
    queryFn: async ({ signal }): Promise<ClassOffering[]> => {
      const classes = await fetchAll<SchoolClass>('/classes', { active: 'true' }, signal);
      return Promise.all(
        classes.sort(bySchoolOrder).map(async (schoolClass) => {
          const list = await apiClient.get<ClassSubjectList>(
            `/classes/${schoolClass.id}/subjects`,
            { signal, query: { sessionId } },
          );
          return { schoolClass, subjects: list.subjects };
        }),
      );
    },
  });

/** Active teaching assignments in a session, optionally for one subject. */
export const activeAssignmentsQuery = (sessionId: string, subjectId?: string) =>
  queryOptions({
    queryKey: ['teaching-assignments', { sessionId, subjectId: subjectId ?? null }],
    queryFn: ({ signal }) =>
      fetchAll<TeachingAssignment>(
        '/teaching-assignments',
        { sessionId, subjectId, active: 'true' },
        signal,
      ),
  });
