import { safeLogUrl } from './safe-log-url';

describe('safeLogUrl', () => {
  it('hides parent results tokens', () => {
    expect(safeLogUrl('/api/v1/public/results/AbCdEfGhIjKlMnOpQrStUv')).toBe(
      '/api/v1/public/results/[redacted]',
    );
    expect(safeLogUrl('/api/v1/public/results/AbCdEfGhIjKlMnOpQrStUv/pdf?x=1')).toBe(
      '/api/v1/public/results/[redacted]/pdf?x=1',
    );
    expect(safeLogUrl('/r/AbCdEfGhIjKlMnOpQrStUv')).toBe('/r/[redacted]');
  });

  it('hides the SMS webhook secret but keeps the provider', () => {
    expect(safeLogUrl('/api/v1/public/sms/delivery/fake/s3cret-value')).toBe(
      '/api/v1/public/sms/delivery/fake/[redacted]',
    );
  });

  it('leaves other URLs alone', () => {
    expect(safeLogUrl('/api/v1/students?page=2')).toBe('/api/v1/students?page=2');
    expect(safeLogUrl(undefined)).toBeUndefined();
  });
});
