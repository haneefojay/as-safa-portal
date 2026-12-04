import { Badge, type BadgeProps } from '@/components/ui/badge';

/** Account and enrolment statuses of students (ACTIVE, GRADUATED, WITHDRAWN), teachers (LEFT) and Admins (REVOKED). */
export type PersonStatus = 'ACTIVE' | 'GRADUATED' | 'WITHDRAWN' | 'LEFT' | 'REVOKED';

const STYLE: Record<PersonStatus, { label: string; tone: NonNullable<BadgeProps['tone']> }> = {
  ACTIVE: { label: 'Active', tone: 'success' },
  GRADUATED: { label: 'Graduated', tone: 'brand' },
  WITHDRAWN: { label: 'Withdrawn', tone: 'neutral' },
  LEFT: { label: 'Left', tone: 'neutral' },
  REVOKED: { label: 'Access revoked', tone: 'neutral' },
};

export function personStatusLabel(status: PersonStatus): string {
  return STYLE[status].label;
}

/** Text carries the meaning; colour only repeats it. */
export function PersonStatusBadge({
  status,
  className,
}: {
  status: PersonStatus;
  className?: string;
}) {
  const { label, tone } = STYLE[status];
  return (
    <Badge tone={tone} className={className}>
      {label}
    </Badge>
  );
}
