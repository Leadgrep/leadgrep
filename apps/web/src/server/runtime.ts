import "server-only";
import { createDatabase } from "@leadgrep/database";
import { getServerEnv } from "@leadgrep/env";
import { createDiscoveryQueue, createQueues, createRedisConnection } from "@leadgrep/queue";
import { createRedisRateLimiter } from "@leadgrep/security";
import { createServerContainer, type ServerContainer } from "./container";
import { createJsonLogger } from "./logger";

/** API write requests per user per minute. */
const WRITE_LIMIT_PER_MINUTE = 120;
/** AI reply drafts per user per minute. */
const AI_LIMIT_PER_MINUTE = 10;

// Survives hot reloads in development, so connections are not leaked on every edit.
const globalStore = globalThis as typeof globalThis & { __leadgrepContainer?: ServerContainer };

function buildContainer(): ServerContainer {
  const env = getServerEnv();
  if (env.ENABLE_MOCK_PROVIDER && env.NODE_ENV === "production") {
    throw new Error("ENABLE_MOCK_PROVIDER must not be enabled when NODE_ENV=production");
  }
  const logger = createJsonLogger(env.LOG_LEVEL);
  const { db } = createDatabase(env.DATABASE_URL, { applicationName: "leadgrep-web" });
  const redis = createRedisConnection(env.REDIS_URL, {
    role: "producer",
    connectionName: "leadgrep-web",
  });
  redis.on("error", (error: Error) =>
    logger.warn({ err: error.message }, "Redis connection error"),
  );

  return createServerContainer({
    db,
    authSecret: env.AUTH_SECRET,
    appUrl: env.APP_URL,
    encryptionKey: env.ENCRYPTION_KEY,
    ai: env,
    providerEnv: env,
    enableMockProvider: env.ENABLE_MOCK_PROVIDER,
    queue: createDiscoveryQueue(createQueues(redis)),
    writeRateLimiter: createRedisRateLimiter(redis, {
      limit: WRITE_LIMIT_PER_MINUTE,
      windowMs: 60_000,
      prefix: "leadgrep:ratelimit:api-write:",
    }),
    aiRateLimiter: createRedisRateLimiter(redis, {
      limit: AI_LIMIT_PER_MINUTE,
      windowMs: 60_000,
      prefix: "leadgrep:ratelimit:ai-reply:",
    }),
    logger,
  });
}

let override: ServerContainer | undefined;

/** The process-wide container, created on first use (never at build time). */
export function getContainer(): ServerContainer {
  if (override) return override;
  globalStore.__leadgrepContainer ??= buildContainer();
  return globalStore.__leadgrepContainer;
}

/** Tests only: route handlers use `container` instead of the environment-built one. */
export function setContainerForTesting(container: ServerContainer | undefined): void {
  override = container;
}
