import { Redis } from "ioredis";

export type RedisConnection = Redis;

export interface RedisConnectionOptions {
  /**
   * `worker`: retries commands indefinitely while Redis is unreachable (required by BullMQ for
   * workers, whose blocking commands must survive reconnects).
   * `producer`: fails commands fast so a web request that enqueues a job errors instead of hanging.
   */
  role?: "worker" | "producer";
  /** Client name shown in `CLIENT LIST`, useful when debugging connections. */
  connectionName?: string;
}

/** Creates an ioredis connection configured for BullMQ. */
export function createRedisConnection(
  url: string,
  options: RedisConnectionOptions = {},
): RedisConnection {
  const role = options.role ?? "worker";
  return new Redis(url, {
    connectionName: options.connectionName,
    maxRetriesPerRequest: role === "worker" ? null : 3,
    enableOfflineQueue: role === "worker",
    // Back off up to 5s between reconnect attempts.
    retryStrategy: (attempt) => Math.min(attempt * 200, 5_000),
  });
}

/** True when Redis answers PING within `timeoutMs`. */
export async function pingRedis(connection: RedisConnection, timeoutMs = 2_000): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Redis ping timed out")), timeoutMs);
    });
    return (await Promise.race([connection.ping(), timeout])) === "PONG";
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
