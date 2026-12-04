import {
  assertValidOptions,
  buildResult,
  type RateLimiter,
  type RateLimitOptions,
} from "./rate-limiter";

/** The subset of an ioredis client this limiter needs (keeps this package free of a Redis dependency). */
export interface RedisEvalClient {
  eval(script: string, numKeys: number, ...args: (string | number)[]): Promise<unknown>;
}

// Atomically increments the window counter and sets its expiry on first hit.
// Returns [count, ttlMs].
const FIXED_WINDOW_SCRIPT = `
local count = redis.call("INCRBY", KEYS[1], ARGV[1])
if count == tonumber(ARGV[1]) then
  redis.call("PEXPIRE", KEYS[1], ARGV[2])
end
local ttl = redis.call("PTTL", KEYS[1])
if ttl < 0 then
  redis.call("PEXPIRE", KEYS[1], ARGV[2])
  ttl = tonumber(ARGV[2])
end
return { count, ttl }
`;

/** Fixed-window limiter shared across processes through Redis. */
export function createRedisRateLimiter(
  redis: RedisEvalClient,
  options: RateLimitOptions,
): RateLimiter {
  assertValidOptions(options);
  const prefix = options.prefix ?? "leadgrep:ratelimit:";

  return {
    async consume(key, cost = 1) {
      const reply = await redis.eval(
        FIXED_WINDOW_SCRIPT,
        1,
        `${prefix}${key}`,
        cost,
        options.windowMs,
      );
      if (!Array.isArray(reply) || reply.length !== 2) {
        throw new Error("Unexpected reply from Redis rate-limit script");
      }
      const count = Number(reply[0]);
      const ttlMs = Number(reply[1]);
      const nowMs = Date.now();
      return buildResult(count, options.limit, nowMs + ttlMs, nowMs);
    },
  };
}
