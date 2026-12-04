import type { Metadata } from 'next';
import { getAcademicContext } from '@/lib/api-server';
import { AssignmentsOverview } from './assignments-overview';

export const metadata: Metadata = { title: 'Assignments' };

export default async function AssignmentsPage() {
  const context = await getAcademicContext();
  return <AssignmentsOverview session={context.activeSession} />;
}
