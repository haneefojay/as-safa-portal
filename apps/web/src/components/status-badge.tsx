import {
  Check,
  CheckCheck,
  Circle,
  CircleDashed,
  CircleDot,
  Send,
  TriangleAlert,
  Undo2,
} from 'lucide-react';
import { Badge, type BadgeProps } from '@/components/ui/badge';

export const STATUSES = [
  'NOT_STARTED',
  'IN_PROGRESS',
  'DRAFT',
  'INCOMPLETE',
  'READY',
  'PUBLISHED',
  'UNPUBLISHED',
  'SENT',
  'DELIVERED',
  'FAILED',
] as const;

export type Status = (typeof STATUSES)[number];

/** Fixed colour, icon and wording per status (design system); colour is never the only cue. */
const statusStyle: Record<
  Status,
  { label: string; tone: NonNullable<BadgeProps['tone']>; Icon: typeof Check }
> = {
  NOT_STARTED: { label: 'Not started', tone: 'neutral', Icon: CircleDashed },
  IN_PROGRESS: { label: 'In progress', tone: 'warning', Icon: CircleDot },
  DRAFT: { label: 'Draft', tone: 'neutral', Icon: CircleDashed },
  INCOMPLETE: { label: 'Incomplete', tone: 'warning', Icon: CircleDot },
  READY: { label: 'Ready', tone: 'brand', Icon: Circle },
  PUBLISHED: { label: 'Published', tone: 'success', Icon: Check },
  UNPUBLISHED: { label: 'Unpublished', tone: 'neutral', Icon: Undo2 },
  SENT: { label: 'Sent', tone: 'brand', Icon: Send },
  DELIVERED: { label: 'Delivered', tone: 'success', Icon: CheckCheck },
  FAILED: { label: 'Failed', tone: 'danger', Icon: TriangleAlert },
};

export function StatusBadge({ status, className }: { status: Status; className?: string }) {
  const { label, tone, Icon } = statusStyle[status];
  return (
    <Badge tone={tone} className={className}>
      <Icon aria-hidden="true" />
      {label}
    </Badge>
  );
}
