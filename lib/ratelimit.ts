// Per-key rate limits, kept in memory per server instance. They blunt abuse of
// a leaked key (for example using /score to probe whether a phone number ever
// attended). With several instances the effective limit is a multiple of these.
//
//   SHOWUP_RATE_REQUESTS_PER_MIN  default 120   requests per key per minute
//   SHOWUP_RATE_ROWS_PER_HOUR     default 20000 people scored or recorded per key per hour

interface Window { start: number; used: number }

const MINUTE = 60_000;
const HOUR = 3_600_000;

function envInt(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

export class RateLimiter {
  private windows = new Map<string, Window>();
  private lastSweep = 0;

  /** Consume `cost` from the window. Returns seconds to wait if over the limit, else 0. */
  take(key: string, cost: number, limit: number, windowMs: number, now = Date.now()): number {
    this.sweep(now);
    const id = `${windowMs}:${key}`;
    let w = this.windows.get(id);
    if (!w || now - w.start >= windowMs) {
      w = { start: now, used: 0 };
      this.windows.set(id, w);
    }
    if (w.used + cost > limit) return Math.max(1, Math.ceil((w.start + windowMs - now) / 1000));
    w.used += cost;
    return 0;
  }

  private sweep(now: number) {
    if (now - this.lastSweep < MINUTE) return;
    this.lastSweep = now;
    for (const [id, w] of this.windows) {
      const windowMs = Number(id.slice(0, id.indexOf(":")));
      if (now - w.start >= windowMs) this.windows.delete(id);
    }
  }
}

const limiter = new RateLimiter();

export const limitRequest = (keyId: string) =>
  limiter.take(keyId, 1, envInt("SHOWUP_RATE_REQUESTS_PER_MIN", 120), MINUTE);

export const limitRows = (keyId: string, rows: number) =>
  limiter.take(keyId, rows, envInt("SHOWUP_RATE_ROWS_PER_HOUR", 20_000), HOUR);
