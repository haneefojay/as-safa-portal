import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './api-client';
import { downloadFile, fileNameFromDisposition } from './download';

describe('fileNameFromDisposition', () => {
  it('reads quoted, bare and UTF-8 encoded names', () => {
    expect(fileNameFromDisposition('attachment; filename="login-details.zip"')).toBe(
      'login-details.zip',
    );
    expect(fileNameFromDisposition('attachment; filename=errors.xlsx')).toBe('errors.xlsx');
    expect(
      fileNameFromDisposition(
        'attachment; filename="x.xlsx"; filename*=UTF-8\'\'JSS1%20list%20-%20rows%20with%20errors.xlsx',
      ),
    ).toBe('JSS1 list - rows with errors.xlsx');
    expect(fileNameFromDisposition('attachment')).toBeNull();
    expect(fileNameFromDisposition(null)).toBeNull();
  });
});

describe('downloadFile', () => {
  let clicked: HTMLAnchorElement[];

  beforeEach(() => {
    clicked = [];
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => 'blob:fake'),
      revokeObjectURL: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push(this);
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('saves the file under the server’s name, sending the cookie', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('zip', {
        status: 200,
        headers: { 'Content-Disposition': 'attachment; filename="login-details.zip"' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(downloadFile('/imports/b1/credentials.zip', 'fallback.zip')).resolves.toBe(
      'login-details.zip',
    );
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/v1/imports/b1/credentials.zip');
    expect(init.credentials).toBe('include');
    expect(clicked).toHaveLength(1);
    expect(clicked[0]?.download).toBe('login-details.zip');
  });

  it('throws the API error instead of saving it as a file', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: {
              code: 'CREDENTIALS_ALREADY_DOWNLOADED',
              message: 'The login details were already downloaded (4 Dec 2026, 10:42).',
              requestId: 'req_1',
            },
          }),
          { status: 410, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    const error = await downloadFile('/imports/b1/credentials.zip', 'x.zip').catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe('CREDENTIALS_ALREADY_DOWNLOADED');
    expect(clicked).toHaveLength(0);
  });

  it('reports a connection lost before or during the download as a network error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(downloadFile('/x', 'x')).rejects.toMatchObject({ code: 'NETWORK_ERROR' });

    const broken = new Response('partial', { status: 200 });
    vi.spyOn(broken, 'blob').mockRejectedValue(new TypeError('network error'));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(broken));
    await expect(downloadFile('/x', 'x')).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    expect(clicked).toHaveLength(0);
  });
});
