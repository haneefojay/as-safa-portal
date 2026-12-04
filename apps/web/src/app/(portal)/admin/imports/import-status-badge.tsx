import type { ImportStatus } from '@asafa/shared';
import { Check, Clock, CircleSlash } from 'lucide-react';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { IMPORT_STATUS_LABEL } from '@/lib/imports';

const STYLE: Record<ImportStatus, { tone: NonNullable<BadgeProps['tone']>; Icon: typeof Check }> = {
  STAGED: { tone: 'warning', Icon: Clock },
  COMMITTED: { tone: 'success', Icon: Check },
  EXPIRED: { tone: 'neutral', Icon: CircleSlash },
};

export function ImportStatusBadge({ status }: { status: ImportStatus }) {
  const { tone, Icon } = STYLE[status];
  return (
    <Badge tone={tone}>
      <Icon aria-hidden="true" />
      {IMPORT_STATUS_LABEL[status]}
    </Badge>
  );
}
