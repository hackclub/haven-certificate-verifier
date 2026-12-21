// Limits how many lookups one visitor (by IP) can make per time window.
// This keeps one person from using up the Airtable budget for everyone,
// and makes guessing names in bulk slow.
//
// It lives in memory, so it resets on restart and isn't shared between
// several copies of the server. That's fine for one instance; put a shared
// store (Redis, etc.) behind the same interface if you run more.

export interface LimitResult {
  allowed: boolean;
  remaining: number;
  resetSeconds: number;
}

export class ClientLimiter {
  private readonly windows = new Map<string, { count: number; resetAt: number }>();
  private lastSweep = 0;

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  hit(clientId: string): LimitResult {
    const now = this.now();
    this.sweep(now);

    let window = this.windows.get(clientId);
    if (!window || window.resetAt <= now) {
      window = { count: 0, resetAt: now + this.windowMs };
      this.windows.set(clientId, window);
    }
    window.count++;

    return {
      allowed: window.count <= this.max,
      remaining: Math.max(0, this.max - window.count),
      resetSeconds: Math.ceil((window.resetAt - now) / 1000),
    };
  }

  /** Drop expired windows now and then so memory doesn't grow forever. */
  private sweep(now: number): void {
    if (now - this.lastSweep < this.windowMs) return;
    this.lastSweep = now;
    for (const [id, window] of this.windows) {
      if (window.resetAt <= now) this.windows.delete(id);
    }
  }
}
