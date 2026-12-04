import { describe, expect, it } from 'vitest';
import { nextSessionName } from './session-name';

describe('nextSessionName', () => {
  it('follows the latest session', () => {
    expect(nextSessionName('2026/2027')).toBe('2027/2028');
  });

  it('starts at this year when there is no valid session', () => {
    const today = new Date(2026, 11, 4);
    expect(nextSessionName(undefined, today)).toBe('2026/2027');
    expect(nextSessionName('Session one', today)).toBe('2026/2027');
  });
});
