import { apiErrorSchema } from '@asafa/shared';
import { API_BASE, ApiError, ClientErrorCode } from './api-client';

/**
 * Multipart upload with progress (photos, FE-1.3). `fetch` cannot report upload progress, so
 * this uses XMLHttpRequest with the same headers, cookie and ADR-0004 errors as `apiClient`.
 */
export function uploadWithProgress<T>(
  method: 'PUT' | 'POST',
  path: string,
  body: FormData,
  onProgress: (fraction: number) => void,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, `${API_BASE}${path}`);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.setRequestHeader('X-Requested-With', 'asafa-web');
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    xhr.onerror = () =>
      reject(
        new ApiError({
          status: 0,
          code: ClientErrorCode.NETWORK_ERROR,
          message: 'Could not reach the server.',
        }),
      );
    xhr.onload = () => {
      let parsed: unknown;
      try {
        parsed = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        parsed = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(parsed as T);
        return;
      }
      const error = apiErrorSchema.safeParse(parsed);
      reject(
        error.success
          ? new ApiError({ status: xhr.status, ...error.data.error })
          : new ApiError({
              status: xhr.status,
              code: xhr.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INTERNAL_ERROR',
              message: xhr.statusText || 'Upload failed',
            }),
      );
    };
    xhr.send(body);
  });
}
