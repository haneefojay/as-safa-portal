/** Student photo rules (ADR-0018), checked before uploading so nobody waits for a refusal. */
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;

/** What is wrong with the chosen file, or null if it can be uploaded. The API checks again. */
export function photoProblem(file: { type: string; size: number }): string | null {
  if (!(PHOTO_TYPES as readonly string[]).includes(file.type)) {
    return 'Choose a JPEG, PNG or WebP photo.';
  }
  if (file.size > MAX_PHOTO_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    return `This photo is ${mb} MB. Choose one under 3 MB.`;
  }
  return null;
}
