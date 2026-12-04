import type { Metadata } from 'next';
import { SubjectsManager } from './subjects-manager';

export const metadata: Metadata = { title: 'Subjects' };

export default function SubjectsPage() {
  return <SubjectsManager />;
}
