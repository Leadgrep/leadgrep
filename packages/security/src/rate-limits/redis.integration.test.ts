import { randomUUID } from "node:crypto";
import { Redis } from "ioredis";
import { afterAll, describe, expect, it } from "vitest";
import { createRedisRateLimiter } from "./redis";

const redisUrl = process.env.REDIS_URL;

describe.skipIf(!redisUrl)("redis rate limiter (integration)", () => {
  const redis = new Redis(redisUrl ?? "", { lazyConnect: false, maxRetriesPerRequest: 1 });
  const prefix = `leadgrep:test:ratelimit:${randomUUID()}:`;

  afterAll(async () => {
    const keys = await redis.keys(`${prefix}*`);
    if (keys.length > 0) await redis.del(...keys);
    redis.disconnect();
  });

  it("enforces the limit atomically across concurrent requests", async () => {
    const limiter = createRedisRateLimiter(redis, { limit: 5, windowMs: 10_000, prefix });
    const results = await Promise.all(Array.from({ length: 8 }, () => limiter.consume("login:1")));
    expect(results.filter((result) => result.allowed)).toHaveLength(5);
    expect(results.filter((result) => !result.allowed)).toHaveLength(3);
    const blocked = results.find((result) => !result.allowed);
    expect(blocked?.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("expires the window", async () => {
    const limiter = createRedisRateLimiter(redis, { limit: 1, windowMs: 200, prefix });
    expect((await limiter.consume("short")).allowed).toBe(true);
    expect((await limiter.consume("short")).allowed).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect((await limiter.consume("short")).allowed).toBe(true);
  });
});
