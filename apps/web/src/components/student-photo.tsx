'use client';

import { Camera, Trash2 } from 'lucide-react';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/sonner';
import { apiClient } from '@/lib/api-client';
import { friendlyMessage } from '@/lib/error-messages';
import { PHOTO_TYPES, photoProblem } from '@/lib/photo-rules';
import { uploadWithProgress } from '@/lib/upload';

type StudentPhotoProps = {
  studentId: string;
  name: string;
  hasPhoto: boolean;
  /** Changes whenever the photo may have changed, so the browser fetches it again. */
  version: string;
  /** Called after an upload or removal, to reload the profile. */
  onChanged: () => void;
};

/**
 * The student's photo (ADR-0018): upload with progress, type and size checked first, remove.
 * Shown only to Admins and the student; never on the parent page.
 */
export function StudentPhoto({ studentId, name, hasPhoto, version, onChanged }: StudentPhotoProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [progress, setProgress] = React.useState<number | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [removing, setRemoving] = React.useState(false);
  const busy = progress !== null || removing;

  async function upload(file: File) {
    const problem = photoProblem(file);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setProgress(0);
    const body = new FormData();
    body.append('photo', file);
    try {
      await uploadWithProgress('PUT', `/students/${studentId}/photo`, body, setProgress);
      toast.success('Photo saved.');
      onChanged();
    } catch (caught) {
      setError(friendlyMessage(caught));
    } finally {
      setProgress(null);
    }
  }

  async function remove() {
    setRemoving(true);
    setError(null);
    try {
      await apiClient.delete(`/students/${studentId}/photo`);
      toast.success('Photo removed.');
      onChanged();
    } catch (caught) {
      setError(friendlyMessage(caught));
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div className="flex items-center gap-4">
      <div className="relative size-24 shrink-0 overflow-hidden rounded-lg border border-line bg-subtle">
        {hasPhoto ? (
          // Authenticated, private image streamed by the API: next/image cannot optimise it.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/api/v1/students/${studentId}/photo?v=${encodeURIComponent(version)}`}
            alt={`Photo of ${name}`}
            width={96}
            height={96}
            className="size-full object-cover"
          />
        ) : (
          <span className="flex size-full items-center justify-center text-small text-ink-600">
            No photo
          </span>
        )}
        {progress !== null ? (
          <span className="absolute inset-x-0 bottom-0 h-1.5 bg-line" aria-hidden="true">
            <span
              className="block h-full bg-brand-600 transition-[width] duration-150"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </span>
        ) : null}
      </div>

      <div className="grid gap-2">
        <input
          ref={inputRef}
          type="file"
          accept={PHOTO_TYPES.join(',')}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void upload(file);
          }}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            loading={progress !== null}
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            <Camera aria-hidden="true" />
            {hasPhoto ? 'Change photo' : 'Add photo'}
          </Button>
          {hasPhoto ? (
            <Button
              variant="ghost"
              size="sm"
              loading={removing}
              disabled={busy}
              onClick={() => void remove()}
            >
              <Trash2 aria-hidden="true" />
              Remove
            </Button>
          ) : null}
        </div>
        <p className="text-small text-ink-600" aria-live="polite">
          {progress !== null
            ? `Uploading… ${Math.round(progress * 100)}%`
            : 'JPEG, PNG or WebP, up to 3 MB.'}
        </p>
        {error ? (
          <p role="alert" className="text-small text-danger-600">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
