import { afterEach, describe, expect, it, vi } from 'vitest';
import { draftKey, readDraft, writeDraft } from './draft-store';

describe('draft store', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('keys drafts by kind, user and sheet', () => {
    expect(draftKey('scores', 'u1', 'c1', 's1', 't1')).toBe('asafa:draft:scores:u1:c1:s1:t1');
  });

  it('round-trips a draft and removes the key when empty', () => {
    const key = draftKey('scores', 'u1', 'c1');
    writeDraft(key, { e1: { base: null, value: { test1: '12', test2: '', exam: '' } } });
    expect(readDraft(key)).toEqual({
      e1: { base: null, value: { test1: '12', test2: '', exam: '' } },
    });
    writeDraft(key, {});
    expect(window.localStorage.getItem(key)).toBeNull();
  });

  it('never throws when storage is blocked or full', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Denied', 'SecurityError');
    });
    expect(() => writeDraft('k', { a: { base: null, value: 1 } })).not.toThrow();
    expect(readDraft('k')).toEqual({});
  });

  it('ignores corrupt stored text', () => {
    window.localStorage.setItem('k', '{not json');
    expect(readDraft('k')).toEqual({});
  });
});
