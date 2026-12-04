import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api-client';
import { AutosaveController, type RunResult } from './autosave';

const networkError = () => new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'offline' });

describe('AutosaveController', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('saves once, 1.5 s after the last of several quick edits', async () => {
    const run = vi.fn<() => Promise<RunResult>>().mockResolvedValue('saved');
    const c = new AutosaveController({ run });
    c.touch();
    await vi.advanceTimersByTimeAsync(1000);
    c.touch();
    await vi.advanceTimersByTimeAsync(1000);
    c.touch();
    expect(c.getStatus().kind).toBe('pending');
    await vi.advanceTimersByTimeAsync(1499);
    expect(run).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(run).toHaveBeenCalledTimes(1);
    expect(c.getStatus().kind).toBe('saved');
  });

  it('keeps showing the last save time after a check that had nothing to send', async () => {
    const at = new Date('2026-12-04T09:42:00Z');
    const run = vi
      .fn<() => Promise<RunResult>>()
      .mockResolvedValueOnce('saved')
      .mockResolvedValueOnce('nothing');
    const c = new AutosaveController({ run, now: () => at });
    c.flush();
    await vi.advanceTimersByTimeAsync(0);
    // An invalid value typed and deleted again: the next check sends nothing.
    c.touch();
    expect(c.getStatus().kind).toBe('pending');
    await vi.advanceTimersByTimeAsync(1500);
    expect(run).toHaveBeenCalledTimes(2);
    expect(c.getStatus()).toEqual({ kind: 'saved', at });
  });

  it('saves straight away on flush (blur)', async () => {
    const run = vi.fn<() => Promise<RunResult>>().mockResolvedValue('saved');
    const c = new AutosaveController({ run });
    c.touch();
    c.flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('never runs two saves at once; an edit during a save runs another after it', async () => {
    let finish!: () => void;
    const run = vi
      .fn<() => Promise<RunResult>>()
      .mockImplementationOnce(() => new Promise((resolve) => (finish = () => resolve('saved'))))
      .mockResolvedValue('saved');
    const c = new AutosaveController({ run });
    c.flush();
    await vi.advanceTimersByTimeAsync(0);
    c.flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(1);
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('retries a network failure with backoff, then succeeds', async () => {
    const run = vi
      .fn<() => Promise<RunResult>>()
      .mockRejectedValueOnce(networkError())
      .mockRejectedValueOnce(networkError())
      .mockResolvedValue('saved');
    const c = new AutosaveController({ run, backoffMs: [2000, 4000] });
    c.flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(c.getStatus()).toMatchObject({ kind: 'error' });
    await vi.advanceTimersByTimeAsync(1999);
    expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(run).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(4000);
    expect(run).toHaveBeenCalledTimes(3);
    expect(c.getStatus().kind).toBe('saved');
  });

  it('does not retry a rejected request by itself', async () => {
    const run = vi
      .fn<() => Promise<RunResult>>()
      .mockRejectedValue(new ApiError({ status: 400, code: 'VALIDATION_FAILED', message: 'Bad' }));
    const c = new AutosaveController({ run });
    c.flush();
    await vi.advanceTimersByTimeAsync(60000);
    expect(run).toHaveBeenCalledTimes(1);
    expect(c.getStatus()).toMatchObject({ kind: 'error', retryAt: null });
  });

  it('runs again straight away when the run asks (stale rows reloaded)', async () => {
    const run = vi
      .fn<() => Promise<RunResult>>()
      .mockResolvedValueOnce('again')
      .mockResolvedValue('nothing');
    const c = new AutosaveController({ run });
    c.flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('stops for good when the results are locked', async () => {
    const run = vi.fn<() => Promise<RunResult>>().mockResolvedValue('locked');
    const c = new AutosaveController({ run });
    c.flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(c.getStatus().kind).toBe('locked');
    c.touch();
    c.flush();
    await vi.advanceTimersByTimeAsync(5000);
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe('AutosaveController stop and resume', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('saves again after a remount (stop then resume), but never after a lock', async () => {
    const run = vi.fn<() => Promise<RunResult>>().mockResolvedValue('saved');
    const c = new AutosaveController({ run });
    c.stop();
    c.resume();
    c.flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(1);

    run.mockResolvedValueOnce('locked');
    c.flush();
    await vi.advanceTimersByTimeAsync(0);
    c.resume();
    c.flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(2);
  });
});
