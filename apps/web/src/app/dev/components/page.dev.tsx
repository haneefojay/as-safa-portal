import type { Metadata } from 'next';
import { ComponentsShowcase } from './showcase';

export const metadata: Metadata = { title: 'Components' };

export default function ComponentsPage() {
  return <ComponentsShowcase />;
}
