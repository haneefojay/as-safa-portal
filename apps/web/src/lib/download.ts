import { API_BASE, ApiError, ClientErrorCode, toApiError } from './api-client';

/**
 * The file name from `Content-Disposition: attachment; filename="..."` (or `filename*=UTF-8''...`),
 * or null when there is none.
 */
export function fileNameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const encoded = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(header);
  if (encoded?.[1]) {
    try {
      return decodeURIComponent(encoded[1].trim());
    } catch {
      // Fall through to the plain name.
    }
  }
  const plain = /filename\s*=\s*"([^"]*)"|filename\s*=\s*([^;]+)/i.exec(header);
  const name = (plain?.[1] ?? plain?.[2])?.trim();
  return name ? name : null;
}

const networkError = () =>
  new ApiError({
    status: 0,
    code: ClientErrorCode.NETWORK_ERROR,
    message: 'Could not reach the server.',
  });

/** Hands a blob to the browser as a saved file. */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  // Give the browser time to start the download before the URL is released.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Downloads an authenticated API file (e.g. `/imports/:id/errors.xlsx`) and saves it. Unlike a
 * plain link, an API error (410 already downloaded, expired) is thrown as an ApiError the page
 * can explain, instead of being saved as a file. A connection that drops part-way through the
 * body throws NETWORK_ERROR.
 */
export async function downloadFile(path: string, fallbackName: string): Promise<string> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      credentials: 'include',
      headers: { 'X-Requested-With': 'asafa-web' },
      cache: 'no-store',
    });
  } catch {
    throw networkError();
  }
  if (!response.ok) throw await toApiError(response);

  let blob: Blob;
  try {
    blob = await response.blob();
  } catch {
    throw networkError();
  }
  const fileName =
    fileNameFromDisposition(response.headers.get('Content-Disposition')) ?? fallbackName;
  saveBlob(blob, fileName);
  return fileName;
}
