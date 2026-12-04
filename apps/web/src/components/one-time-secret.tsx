'use client';

import { Check, Copy, KeyRound } from 'lucide-react';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

type OneTimeSecretProps = {
  open: boolean;
  /** "Password for Aisha Bello" */
  title: string;
  /** Who it is for and how they log in: "Login ID: ASA/2026/0142". */
  description?: React.ReactNode;
  secret: string;
  /** Called only after the user confirms they have noted the secret. */
  onAcknowledge: () => void;
  /** Extra buttons beside "I have noted it", e.g. "Print slip". */
  actions?: React.ReactNode;
};

/**
 * Shows a generated password once (ADR-0005). It cannot be dismissed by Esc, clicking outside
 * or a close button: only "I have noted it" closes it, because the API will not show it again.
 */
export function OneTimeSecret({
  open,
  title,
  description,
  secret,
  onAcknowledge,
  actions,
}: OneTimeSecretProps) {
  const [copied, setCopied] = React.useState(false);
  const labelId = React.useId();

  async function copy() {
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <Dialog
      open={open}
      // Ignore every close request; only the acknowledge button closes this dialog.
      onOpenChange={() => undefined}
    >
      <DialogContent
        hideClose
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader className="pr-0">
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="size-5 text-brand-500" aria-hidden="true" />
            {title}
          </DialogTitle>
          {description ? (
            <DialogDescription asChild>
              <div>{description}</div>
            </DialogDescription>
          ) : null}
        </DialogHeader>

        <div className="flex items-center justify-between gap-3 rounded-md border border-brand-200 bg-brand-50 px-4 py-3">
          <div className="grid gap-1">
            <span id={labelId} className="text-micro text-ink-600">
              Password
            </span>
            <output
              aria-labelledby={labelId}
              className="font-mono text-[1.75rem] leading-none font-semibold tracking-[0.2em] text-ink-900 select-all"
            >
              {secret}
            </output>
          </div>
          <Button variant="secondary" size="sm" onClick={() => void copy()}>
            {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            {copied ? 'Copied' : 'Copy'}
          </Button>
        </div>
        <p className="text-small text-warning-600" role="note">
          Write it down or copy it now. It will not be shown again. The user must change it at first
          login.
        </p>
        <span className="sr-only" aria-live="polite">
          {copied ? 'Password copied' : ''}
        </span>

        <DialogFooter>
          {actions}
          <Button
            onClick={() => {
              setCopied(false);
              onAcknowledge();
            }}
          >
            I have noted it
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
