'use client';

import type { SmsLogItem } from '@asafa/shared';
import { MessageSquareText } from 'lucide-react';
import * as React from 'react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/sonner';
import { apiClient } from '@/lib/api-client';
import { newIdempotencyKey } from '@/lib/idempotency';
import { formatMaskedPhone } from '@/lib/phone-display';

/**
 * FE-6.2 "Resend results link": a new link texted to the parent's phone as it is now, e.g. after
 * the number was corrected for an undeliverable text. The old link stops working. One key per
 * opening of the dialog, so a retry after a dropped connection never sends twice.
 */
export function ResendLinkButton({
  enrollmentId,
  termId,
  childName,
}: {
  enrollmentId: string;
  termId: string;
  childName: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [key, setKey] = React.useState(newIdempotencyKey);

  function openChange(next: boolean) {
    if (next) setKey(newIdempotencyKey());
    setOpen(next);
  }

  async function resend() {
    const item = await apiClient.post<SmsLogItem>(
      `/enrollments/${enrollmentId}/terms/${termId}/parent-link/resend`,
      undefined,
      { headers: { 'Idempotency-Key': key } },
    );
    setOpen(false);
    toast.success(`New results link sent to ${formatMaskedPhone(item.phone)}.`);
  }

  return (
    <>
      <Button type="button" variant="secondary" size="sm" onClick={() => openChange(true)}>
        <MessageSquareText aria-hidden="true" />
        Resend results link
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={openChange}
        title={`Text a new results link to ${childName}’s parent?`}
        description="The old link stops working. The text goes to the parent phone saved on the student’s record now, and costs about 1 SMS unit."
        confirmLabel="Send new link"
        onConfirm={resend}
      />
    </>
  );
}
