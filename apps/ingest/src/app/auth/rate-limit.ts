export interface RateLimiter {
  /** Counts an attempt; false once the key is over its limit in this window. */
  hit(key: string): boolean;
  /** True if the key is already over its limit, without counting. */
  blocked(key: string): boolean;
  reset(key: string): void;
}

/**
 * Fixed-window counter in memory. Enough for one ingest instance on a home
 * server; old windows are swept as they are touched.
 */
export function createRateLimiter(
  max: number,
  windowMs: number,
  now: () => number = Date.now,
): RateLimiter {
  const windows = new Map<string, { start: number; count: number }>();

  const current = (key: string) => {
    const t = now();
    let entry = windows.get(key);
    if (!entry || t - entry.start >= windowMs) {
      entry = { start: t, count: 0 };
      windows.set(key, entry);
    }
    if (windows.size > 10_000) {
      for (const [k, w] of windows) {
        if (t - w.start >= windowMs) windows.delete(k);
      }
    }
    return entry;
  };

  return {
    hit(key) {
      const entry = current(key);
      entry.count++;
      return entry.count <= max;
    },
    blocked(key) {
      return current(key).count >= max;
    },
    reset(key) {
      windows.delete(key);
    },
  };
}
