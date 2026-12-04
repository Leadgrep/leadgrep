export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  /** When the current window resets. */
  resetAt: Date;
  /** Seconds to wait before retrying; 0 when allowed. */
  retryAfterSeconds: number;
}

export interface RateLimiter {
  /** Records `cost` hits for `key` and reports whether the request is within the limit. */
  consume(key: string, cost?: number): Promise<RateLimitResult>;
}

export interface RateLimitOptions {
  /** Max hits per window. */
  limit: number;
  windowMs: number;
  /** Prefix keeps unrelated limiters apart when they share a store. */
  prefix?: string;
}

export function buildResult(
  count: number,
  limit: number,
  resetAtMs: number,
  nowMs: number,
): RateLimitResult {
  const allowed = count <= limit;
  return {
    allowed,
    limit,
    remaining: Math.max(0, limit - count),
    resetAt: new Date(resetAtMs),
    retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000)),
  };
}

export function assertValidOptions(options: RateLimitOptions): void {
  if (!Number.isInteger(options.limit) || options.limit < 1) {
    throw new RangeError("Rate limit `limit` must be a positive integer");
  }
  if (!Number.isInteger(options.windowMs) || options.windowMs < 1) {
    throw new RangeError("Rate limit `windowMs` must be a positive integer");
  }
}
