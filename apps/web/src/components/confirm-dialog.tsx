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
import { friendlyMessage } from '@/lib/error-messages';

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
  /**
   * Runs the action; the dialog stays open with a spinner until it settles. If it throws, the
   * error is shown in the dialog and the user can try again or cancel; close it yourself on success.
   */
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
  const [error, setError] = React.useState<string | null>(null);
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
      setError(null);
    }
    onOpenChange(next);
  }

  async function handleConfirm(event: React.FormEvent) {
    event.preventDefault();
    if (pending || !typedOk || !tickOk) return;
    setPending(true);
    setError(null);
    try {
      await onConfirm();
      setTyped('');
      setTicked(false);
    } catch (caught) {
      setError(friendlyMessage(caught));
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

        <form className="grid gap-4" onSubmit={(event) => void handleConfirm(event)}>
          {typeToConfirm ? (
            <div className="grid gap-1.5">
              <Label htmlFor={typedId}>
                Type <span className="font-bold">{typeToConfirm}</span> to confirm
              </Label>
              <Input
                id={typedId}
                value={typed}
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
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

          {error ? (
            <p role="alert" className="text-small text-danger-700">
              {error}
            </p>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => handleOpenChange(false)}
            >
              {cancelLabel}
            </Button>
            <Button
              variant={destructive ? 'destructive' : 'primary'}
              disabled={!typedOk || !tickOk}
              loading={pending}
              type="submit"
            >
              {confirmLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
