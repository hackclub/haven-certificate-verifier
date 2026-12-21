// Spaces out calls to Airtable so we never go over its limit.
//
// Airtable allows 5 requests per second per base. If you go over, it answers
// 429 and you have to wait 30 seconds before it accepts requests again.
// This limiter runs tasks one slot at a time (at most `requestsPerSecond`)
// and can be paused for the 30-second penalty when a 429 slips through.

export class QueueFullError extends Error {
  constructor() {
    super("Too many lookups waiting for Airtable");
  }
}

interface Job<T> {
  run: () => Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

export class RateLimiter {
  private readonly intervalMs: number;
  private readonly queue: Job<unknown>[] = [];
  private nextSlotAt = 0;
  private pausedUntil = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    requestsPerSecond: number,
    private readonly maxQueue: number,
    private readonly now: () => number = Date.now,
  ) {
    this.intervalMs = Math.ceil(1000 / requestsPerSecond);
  }

  /** Queue `run` and resolve with its result once a slot is free. */
  schedule<T>(run: () => Promise<T>): Promise<T> {
    if (this.queue.length >= this.maxQueue) return Promise.reject(new QueueFullError());
    return new Promise<T>((resolve, reject) => {
      this.queue.push({ run, resolve, reject } as Job<unknown>);
      this.pump();
    });
  }

  /** Stop sending anything for `ms` (used after a 429). */
  pause(ms: number): void {
    this.pausedUntil = Math.max(this.pausedUntil, this.now() + ms);
  }

  /** Milliseconds until the limiter is unpaused (0 if it isn't paused). */
  pausedFor(): number {
    return Math.max(0, this.pausedUntil - this.now());
  }

  get waiting(): number {
    return this.queue.length;
  }

  private pump(): void {
    if (this.timer || this.queue.length === 0) return;

    const now = this.now();
    const readyAt = Math.max(this.nextSlotAt, this.pausedUntil);
    if (readyAt > now) {
      this.timer = setTimeout(() => {
        this.timer = null;
        this.pump();
      }, readyAt - now);
      return;
    }

    const job = this.queue.shift()!;
    this.nextSlotAt = now + this.intervalMs;
    job.run().then(job.resolve, job.reject);
    this.pump();
  }
}
