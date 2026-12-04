import {
  type ClassStudentList,
  type ClassSubjectList,
  type Department,
  type SchoolClass,
  type SetClassTeacherResponse,
  type Subject,
  type SubjectGroup,
  type SubjectMatrix,
  type TeacherListItem,
  type TeachingAssignment,
} from '@asafa/shared';
import { queryOptions } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { fetchAll } from '@/lib/fetch-all';

/** Queries shared by the class page's tabs, so a change in one tab refreshes the others. */
export const classQueries = {
  subjects: (classId: string, sessionId: string) =>
    queryOptions({
      queryKey: ['class-subjects', classId, sessionId],
      queryFn: ({ signal }) =>
        apiClient.get<ClassSubjectList>(`/classes/${classId}/subjects`, {
          signal,
          query: { sessionId },
        }),
    }),
  students: (classId: string, sessionId: string) =>
    queryOptions({
      queryKey: ['class-students', classId, sessionId],
      queryFn: ({ signal }) =>
        apiClient.get<ClassStudentList>(`/classes/${classId}/students`, {
          signal,
          query: { sessionId },
        }),
    }),
  classTeacher: (classId: string, sessionId: string) =>
    queryOptions({
      queryKey: ['class-teacher', classId, sessionId],
      queryFn: ({ signal }) =>
        apiClient.get<SetClassTeacherResponse>(`/classes/${classId}/class-teacher`, {
          signal,
          query: { sessionId },
        }),
    }),
  assignments: (classId: string, sessionId: string) =>
    queryOptions({
      queryKey: ['teaching-assignments', { classId, sessionId }],
      queryFn: ({ signal }) =>
        fetchAll<TeachingAssignment>(
          '/teaching-assignments',
          { classId, sessionId, active: 'true' },
          signal,
        ),
    }),
  groups: (classId: string, sessionId: string) =>
    queryOptions({
      queryKey: ['subject-groups', classId, sessionId],
      queryFn: ({ signal }) =>
        apiClient.get<{ items: SubjectGroup[] }>(`/classes/${classId}/subject-groups`, {
          signal,
          query: { sessionId },
        }),
    }),
  matrix: (classId: string, sessionId: string) =>
    queryOptions({
      queryKey: ['subject-matrix', classId, sessionId],
      queryFn: ({ signal }) =>
        apiClient.get<SubjectMatrix>(`/classes/${classId}/subject-matrix`, {
          signal,
          query: { sessionId },
        }),
    }),
};

/** School-wide lists used by pickers. */
export const pickerQueries = {
  activeSubjects: () =>
    queryOptions({
      queryKey: ['subjects', 'active-all'],
      queryFn: ({ signal }) => fetchAll<Subject>('/subjects', { active: 'true' }, signal),
    }),
  activeTeachers: () =>
    queryOptions({
      queryKey: ['teachers', 'active-all'],
      queryFn: ({ signal }) => fetchAll<TeacherListItem>('/teachers', { status: 'ACTIVE' }, signal),
    }),
  classes: () =>
    queryOptions({
      queryKey: ['classes', 'active-all'],
      queryFn: ({ signal }) => fetchAll<SchoolClass>('/classes', { active: 'true' }, signal),
    }),
  departments: () =>
    queryOptions({
      queryKey: ['departments', 'all'],
      queryFn: ({ signal }) => fetchAll<Department>('/departments', {}, signal),
    }),
};
