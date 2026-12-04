import {
  assertValidOptions,
  buildResult,
  type RateLimiter,
  type RateLimitOptions,
} from "./rate-limiter";

export interface MemoryRateLimiterOptions extends RateLimitOptions {
  /** Injectable clock for tests. */
  now?: () => number;
  /** Upper bound on tracked keys; expired keys are swept when exceeded. */
  maxKeys?: number;
}

/**
 * Fixed-window limiter held in process memory.
 * Suitable for a single web instance; use the Redis limiter when running several replicas.
 */
export function createMemoryRateLimiter(options: MemoryRateLimiterOptions): RateLimiter {
  assertValidOptions(options);
  const now = options.now ?? Date.now;
  const maxKeys = options.maxKeys ?? 10_000;
  const windows = new Map<string, { count: number; resetAt: number }>();

  const sweep = (currentTime: number) => {
    for (const [key, entry] of windows) {
      if (entry.resetAt <= currentTime) windows.delete(key);
    }
  };

  return {
    async consume(key, cost = 1) {
      const currentTime = now();
      const storeKey = `${options.prefix ?? ""}${key}`;
      let entry = windows.get(storeKey);

      if (!entry || entry.resetAt <= currentTime) {
        if (windows.size >= maxKeys) sweep(currentTime);
        entry = { count: 0, resetAt: currentTime + options.windowMs };
        windows.set(storeKey, entry);
      }

      entry.count += cost;
      return buildResult(entry.count, options.limit, entry.resetAt, currentTime);
    },
  };
}
