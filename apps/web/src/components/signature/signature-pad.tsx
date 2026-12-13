'use client';

import { type SignatureStatus } from '@asafa/shared';
import { ImageUp, PenLine } from 'lucide-react';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardLabel,
} from '@/components/ui/card';
import { toast } from '@/components/ui/sonner';
import { API_BASE, apiClient } from '@/lib/api-client';
import { friendlyMessage } from '@/lib/error-messages';

/** What the API accepts (it checks again, then cleans the image to black on white). */
export const SIGNATURE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const SIGNATURE_MAX_BYTES = 3 * 1024 * 1024;

/** The canvas's drawing size; it is shown scaled to the card width (3:1). */
const WIDTH = 900;
const HEIGHT = 300;

export function signatureFileProblem(file: { type: string; size: number }): string | null {
  if (!SIGNATURE_TYPES.includes(file.type)) return 'Choose a photo: PNG, JPEG or WebP.';
  if (file.size > SIGNATURE_MAX_BYTES) return 'Choose a photo under 3 MB.';
  return null;
}

type SignaturePadProps = {
  /** CardLabel, e.g. "Your signature". */
  title: string;
  description: React.ReactNode;
  /** API paths (without /api/v1): `PUT` to save, `GET` for the image. */
  savePath: string;
  imagePath: string;
  /** When the signature on file was last changed; null when there is none. */
  updatedAt: string | null;
  onSaved?: (status: SignatureStatus) => void;
};

/**
 * Draw a signature with a finger or mouse, or upload a photo of one (FE, report card template,
 * Dec 2026). Report cards print it under the remark. A plain canvas with pointer events: no
 * library. Drawing is pointer-only; the upload button is the keyboard route.
 */
export function SignaturePad({
  title,
  description,
  savePath,
  imagePath,
  updatedAt: initialUpdatedAt,
  onSaved,
}: SignaturePadProps) {
  const [updatedAt, setUpdatedAt] = React.useState(initialUpdatedAt);
  const [drawing, setDrawing] = React.useState(initialUpdatedAt === null);
  const [hasInk, setHasInk] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const last = React.useRef<{ x: number; y: number } | null>(null);
  const errorId = React.useId();

  const context = () => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return null;
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'black';
    return ctx;
  };

  /** White paper, so the saved PNG is black on white (the API cleans it either way). */
  const paintWhite = (canvas: HTMLCanvasElement | null) => {
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  };

  const clear = () => {
    paintWhite(canvasRef.current);
    setHasInk(false);
  };

  const startDrawing = () => {
    setHasInk(false);
    setDrawing(true);
  };

  function point(event: React.PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * WIDTH,
      y: ((event.clientY - rect.top) / rect.height) * HEIGHT,
    };
  }

  function onPointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    const p = point(event);
    last.current = p;
    const ctx = context();
    if (!ctx) return;
    // A dot for a tap, so short strokes (dots on i, j) show.
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
    ctx.fillStyle = 'black';
    ctx.fill();
    setHasInk(true);
  }

  function onPointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!last.current) return;
    const ctx = context();
    if (!ctx) return;
    const p = point(event);
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
  }

  function onPointerUp() {
    last.current = null;
  }

  async function send(file: Blob, name: string) {
    setError(null);
    setSaving(true);
    const body = new FormData();
    body.append('signature', file, name);
    try {
      const status = await apiClient.put<SignatureStatus>(savePath, body);
      setUpdatedAt(status.updatedAt);
      setDrawing(false);
      toast.success('Signature saved.');
      onSaved?.(status);
    } catch (caught) {
      setError(friendlyMessage(caught));
    } finally {
      setSaving(false);
    }
  }

  function saveDrawing() {
    canvasRef.current?.toBlob((blob) => {
      if (blob) void send(blob, 'signature.png');
    }, 'image/png');
  }

  function upload(file: File) {
    const problem = signatureFileProblem(file);
    if (problem) {
      setError(problem);
      return;
    }
    void send(file, file.name);
  }

  return (
    <Card>
      <CardHeader>
        <div>
          <CardLabel>{title}</CardLabel>
          <CardDescription>{description}</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="grid gap-3">
        {drawing ? (
          <>
            <canvas
              ref={(node) => {
                // A new canvas each time drawing starts: paint it white once, on mount.
                if (node && canvasRef.current !== node) paintWhite(node);
                canvasRef.current = node;
              }}
              width={WIDTH}
              height={HEIGHT}
              aria-label="Signature area: sign here with your finger or mouse"
              aria-describedby={error ? errorId : undefined}
              className="aspect-[3/1] w-full max-w-xl cursor-crosshair touch-none rounded-md border border-line-strong bg-white"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
            />
            <p className="text-small text-ink-600">
              Sign inside the box as you would on paper. On a phone, turn it sideways for more room.
            </p>
          </>
        ) : updatedAt ? (
          <div className="flex aspect-[3/1] w-full max-w-xl items-center justify-center rounded-md border border-line bg-white p-3">
            {/* A private image from the API (same origin, session cookie); not for next/image. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`${API_BASE}${imagePath}?v=${encodeURIComponent(updatedAt)}`}
              alt={`${title} on file`}
              className="max-h-full max-w-full object-contain"
            />
          </div>
        ) : null}
        <input
          ref={fileRef}
          type="file"
          accept={SIGNATURE_TYPES.join(',')}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) upload(file);
          }}
        />
        {error ? (
          <p id={errorId} role="alert" className="text-small font-semibold text-danger-600">
            {error}
          </p>
        ) : null}
      </CardContent>
      <CardFooter className="flex-col-reverse items-stretch gap-2 sm:flex-row sm:items-center sm:justify-end">
        <Button
          variant="ghost"
          disabled={saving}
          onClick={() => fileRef.current?.click()}
          className="sm:mr-auto"
        >
          <ImageUp aria-hidden="true" />
          Upload a photo instead
        </Button>
        {drawing ? (
          <>
            {updatedAt ? (
              <Button variant="ghost" disabled={saving} onClick={() => setDrawing(false)}>
                Cancel
              </Button>
            ) : null}
            <Button variant="secondary" disabled={!hasInk || saving} onClick={clear}>
              Clear
            </Button>
            <Button loading={saving} disabled={!hasInk} onClick={saveDrawing}>
              Save signature
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={startDrawing}>
            <PenLine aria-hidden="true" />
            Draw a new signature
          </Button>
        )}
      </CardFooter>
    </Card>
  );
}
