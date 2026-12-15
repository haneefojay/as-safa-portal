import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, createNonce, usesNonce } from './csp';

const directive = (policy: string, name: string) =>
  policy
    .split('; ')
    .find((d) => d.startsWith(`${name} `))
    ?.slice(name.length + 1);

describe('contentSecurityPolicy', () => {
  it('allows only nonce-carrying scripts on dynamic routes', () => {
    const policy = contentSecurityPolicy({ nonce: 'abc123==', dev: false });
    expect(directive(policy, 'script-src')).toBe("'nonce-abc123==' 'strict-dynamic'");
    expect(policy).not.toContain('unsafe-eval');
  });

  it('gives the cached website pages a static policy with no third-party sources', () => {
    const policy = contentSecurityPolicy({ nonce: null, dev: false });
    expect(directive(policy, 'script-src')).toBe("'self' 'unsafe-inline'");
    expect(policy).not.toMatch(/https?:|\*/);
  });

  it('locks down framing, plugins, base and form targets', () => {
    const policy = contentSecurityPolicy({ nonce: 'n', dev: false });
    expect(directive(policy, 'frame-ancestors')).toBe("'none'");
    expect(directive(policy, 'object-src')).toBe("'none'");
    expect(directive(policy, 'base-uri')).toBe("'self'");
    expect(directive(policy, 'form-action')).toBe("'self'");
    expect(directive(policy, 'connect-src')).toBe("'self'");
  });

  it('allows eval and the reload socket only in development', () => {
    const policy = contentSecurityPolicy({ nonce: 'n', dev: true });
    expect(directive(policy, 'script-src')).toContain("'unsafe-eval'");
    expect(directive(policy, 'connect-src')).toBe("'self' ws:");
  });
});

describe('usesNonce', () => {
  it.each([
    ['/admin', true],
    ['/admin/students', true],
    ['/teacher/scores', true],
    ['/student', true],
    ['/login', true],
    ['/change-password', true],
    ['/r/AbCdEf', true],
    ['/', false],
    ['/news/sports-day', false],
    ['/admissions', false],
    ['/administration', false],
    ['/results', false],
  ])('%s → %s', (path, expected) => {
    expect(usesNonce(path)).toBe(expected);
  });
});

describe('createNonce', () => {
  it('makes a fresh 128-bit base64 value each time', () => {
    const a = createNonce();
    expect(a).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(createNonce()).not.toBe(a);
  });
});
