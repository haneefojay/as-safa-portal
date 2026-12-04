'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type ConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** States the consequence: "Publish JSS2 A First Term results and text 42 parents?" */
  title: string;
  /** What happens next, with real numbers. */
  description?: React.ReactNode;
  /** Says what happens: "Publish and send", "Revoke access". Never "OK". */
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  /** Costly actions: the user must type this text (e.g. the class name) to confirm. */
  typeToConfirm?: string;
  /** Costly actions: the user must tick this statement to confirm. */
  acknowledgement?: string;
  /** Runs the action; the dialog stays open with a spinner until it settles. */
  onConfirm: () => void | Promise<void>;
};

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  destructive = false,
  typeToConfirm,
  acknowledgement,
  onConfirm,
}: ConfirmDialogProps) {
  const [typed, setTyped] = React.useState('');
  const [ticked, setTicked] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const typedId = React.useId();
  const tickId = React.useId();

  const typedOk =
    !typeToConfirm || typed.trim().toLowerCase() === typeToConfirm.trim().toLowerCase();
  const tickOk = !acknowledgement || ticked;

  function handleOpenChange(next: boolean) {
    if (pending) return;
    if (!next) {
      setTyped('');
      setTicked(false);
    }
    onOpenChange(next);
  }

  async function handleConfirm() {
    setPending(true);
    try {
      await onConfirm();
      setTyped('');
      setTicked(false);
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent role="alertdialog">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? (
            <DialogDescription asChild>
              <div>{description}</div>
            </DialogDescription>
          ) : null}
        </DialogHeader>

        {typeToConfirm ? (
          <div className="grid gap-1.5">
            <Label htmlFor={typedId}>
              Type <span className="font-bold">{typeToConfirm}</span> to confirm
            </Label>
            <Input
              id={typedId}
              value={typed}
              autoComplete="off"
              onChange={(event) => setTyped(event.target.value)}
            />
          </div>
        ) : null}

        {acknowledgement ? (
          <div className="flex items-start gap-3">
            <Checkbox
              id={tickId}
              className="mt-0.5"
              checked={ticked}
              onCheckedChange={(state) => setTicked(state === true)}
            />
            <Label htmlFor={tickId} className="font-normal">
              {acknowledgement}
            </Label>
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="secondary" disabled={pending} onClick={() => handleOpenChange(false)}>
            {cancelLabel}
          </Button>
          <Button
            variant={destructive ? 'destructive' : 'primary'}
            disabled={!typedOk || !tickOk}
            loading={pending}
            onClick={() => void handleConfirm()}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
