import { isApiError } from '@/lib/api-client';
import { friendlyMessage } from '@/lib/error-messages';

/**
 * What one save attempt did. `nothing`: no valid changes to send. `saved`: sent and stored.
 * `again`: part of the work is left (e.g. stale rows were reloaded and the rest must be resent).
 * `locked`: the results became read-only (423), so stop saving.
 */
export type RunResult = 'nothing' | 'saved' | 'again' | 'locked';

export type SaveStatus =
  | { kind: 'idle' }
  | { kind: 'pending' }
  | { kind: 'saving' }
  | { kind: 'saved'; at: Date }
  | { kind: 'error'; message: string; retryAt: Date | null }
  | { kind: 'locked' };

export type AutosaveOptions = {
  /** Sends the current changes. Throws an ApiError when the request fails. */
  run: () => Promise<RunResult>;
  /** Wait after the last edit before saving (design system: 1.5 s). */
  delayMs?: number;
  /** Waits between automatic retries after a network or server failure. */
  backoffMs?: readonly number[];
  now?: () => Date;
};

export const AUTOSAVE_DELAY_MS = 1500;
export const RETRY_BACKOFF_MS = [2000, 4000, 8000, 16000, 30000] as const;

/** Worth retrying by itself: no connection, the server failed, or rate limiting. */
export function isRetryable(error: unknown): boolean {
  if (!isApiError(error)) return true;
  return error.status === 0 || error.status === 429 || error.status >= 500;
}

/**
 * Debounced, one-at-a-time saving for score sheets and comments (FE-4.1). Edits call `touch()`;
 * leaving a field calls `flush()`. Only one request runs at a time; edits made during it trigger
 * another save when it finishes. Network and server failures retry with backoff; the unsaved
 * edits stay with the caller (memory and localStorage), so nothing is lost meanwhile.
 */
export class AutosaveController {
  private status: SaveStatus = { kind: 'idle' };
  /** When the last save went through, so "Saved 10:42" survives a check that sent nothing. */
  private lastSavedAt: Date | null = null;
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private runAgain = false;
  private failures = 0;
  private stopped = false;
  private locked = false;
  private readonly delayMs: number;
  private readonly backoffMs: readonly number[];
  private readonly now: () => Date;

  private run: () => Promise<RunResult>;

  constructor(options: AutosaveOptions) {
    this.run = options.run;
    this.delayMs = options.delayMs ?? AUTOSAVE_DELAY_MS;
    this.backoffMs = options.backoffMs ?? RETRY_BACKOFF_MS;
    this.now = options.now ?? (() => new Date());
  }

  getStatus = (): SaveStatus => this.status;

  /** Replaces the save function (React passes the newest closure after each render). */
  setRun(run: () => Promise<RunResult>): void {
    this.run = run;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Something changed: save after a quiet moment. */
  touch(): void {
    if (this.stopped) return;
    // A pending automatic retry is replaced by the normal delay: the new edit is sent with it.
    this.schedule(this.delayMs);
    if (this.status.kind !== 'saving' && this.status.kind !== 'error') {
      this.setStatus({ kind: 'pending' });
    }
  }

  /** Save now (a field lost focus, or the teacher pressed Retry). */
  flush(): void {
    if (this.stopped) return;
    this.clearTimer();
    void this.execute();
  }

  /** The results are locked or the page is closing: stop saving. */
  stop(locked = false): void {
    this.stopped = true;
    this.clearTimer();
    if (locked) {
      this.locked = true;
      this.setStatus({ kind: 'locked' });
    }
  }

  /**
   * Starts saving again after `stop()` (React may unmount and remount a component, e.g. in
   * Strict Mode), unless the results were locked.
   */
  resume(): void {
    if (!this.locked) this.stopped = false;
  }

  private schedule(ms: number): void {
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.execute();
    }, ms);
  }

  private clearTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private setStatus(status: SaveStatus): void {
    this.status = status;
    for (const listener of this.listeners) listener();
  }

  private async execute(): Promise<void> {
    if (this.stopped) return;
    if (this.running) {
      this.runAgain = true;
      return;
    }
    this.running = true;
    this.runAgain = false;
    this.setStatus({ kind: 'saving' });
    try {
      const result = await this.run();
      this.failures = 0;
      if (result === 'locked') {
        this.running = false;
        this.stop(true);
        return;
      }
      if (result !== 'nothing') this.lastSavedAt = this.now();
      this.setStatus(this.lastSavedAt ? { kind: 'saved', at: this.lastSavedAt } : { kind: 'idle' });
      if (result === 'again') this.runAgain = true;
    } catch (error) {
      if (isRetryable(error)) {
        const wait = this.backoffMs[Math.min(this.failures, this.backoffMs.length - 1)] ?? 30000;
        this.failures += 1;
        this.setStatus({
          kind: 'error',
          message: friendlyMessage(error),
          retryAt: new Date(this.now().getTime() + wait),
        });
        this.running = false;
        this.runAgain = false;
        this.schedule(wait);
        return;
      }
      // A rejection (e.g. validation): retrying the same request would fail the same way.
      this.setStatus({ kind: 'error', message: friendlyMessage(error), retryAt: null });
      this.runAgain = false;
    }
    this.running = false;
    if (this.runAgain && !this.stopped) {
      this.runAgain = false;
      void this.execute();
    }
  }
}
