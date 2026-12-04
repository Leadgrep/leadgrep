import type { AddressInfo } from "node:net";
import { createCredentialResolver, createSchedulingService, type Logger } from "@leadgrep/core";
import { createDatabase, createRepositories, sql } from "@leadgrep/database";
import type { WorkerEnv } from "@leadgrep/env";
import { ProviderRegistry } from "@leadgrep/providers";
import {
  createDiscoveryQueue,
  createQueues,
  createQueueWorker,
  createRedisConnection,
  pingRedis,
  QUEUE_NAMES,
  registerJobSchedulers,
  type Worker,
} from "@leadgrep/queue";
import { createCredentialCipher } from "@leadgrep/security";
import { createHealthServer } from "./health";
import { createMaintenanceProcessor, createMonitorSchedulingProcessor } from "./processors";

export interface RunningWorker {
  /** Port the health server listens on. */
  healthPort: number;
  /** Stops accepting jobs, waits for active jobs, then closes all connections. Idempotent. */
  stop(): Promise<void>;
}

export interface StartWorkerOptions {
  env: Pick<
    WorkerEnv,
    "DATABASE_URL" | "REDIS_URL" | "ENCRYPTION_KEY" | "WORKER_CONCURRENCY" | "WORKER_HEALTH_PORT"
  >;
  logger: Logger;
  /** Source providers. Empty until provider adapters are added; other distributions pass their own. */
  providers?: ProviderRegistry;
  /** Redis key prefix override (tests). */
  queuePrefix?: string;
  /** Scheduler tick interval override (tests). */
  monitorTickEveryMs?: number;
}

export async function startWorker(options: StartWorkerOptions): Promise<RunningWorker> {
  const { env, logger } = options;
  // Fails fast on a missing/invalid key before touching any infrastructure.
  const cipher = createCredentialCipher(env.ENCRYPTION_KEY);

  const database = createDatabase(env.DATABASE_URL, { applicationName: "leadgrep-worker" });
  const redis = createRedisConnection(env.REDIS_URL, {
    role: "worker",
    connectionName: "leadgrep-worker",
  });
  redis.on("error", (error: Error) =>
    logger.warn({ err: error.message }, "Redis connection error"),
  );

  const queuePrefix = options.queuePrefix ? { prefix: options.queuePrefix } : {};
  const queues = createQueues(redis, queuePrefix);
  const repositories = createRepositories(database.db);
  const providers = options.providers ?? new ProviderRegistry();

  const scheduling = createSchedulingService({
    repositories,
    queue: createDiscoveryQueue(queues),
    providers,
    credentials: createCredentialResolver({ repositories, cipher }),
    logger,
  });

  let shuttingDown = false;
  const health = createHealthServer({
    isShuttingDown: () => shuttingDown,
    checks: {
      database: async () => {
        await database.db.execute(sql`select 1`);
        return true;
      },
      redis: () => pingRedis(redis),
    },
  });

  const workers: Worker[] = [];
  try {
    await new Promise<void>((resolve, reject) => {
      health.once("error", reject);
      health.listen(env.WORKER_HEALTH_PORT, () => resolve());
    });

    await registerJobSchedulers(
      queues,
      options.monitorTickEveryMs ? { monitorTickEveryMs: options.monitorTickEveryMs } : {},
    );

    workers.push(
      createQueueWorker(
        QUEUE_NAMES.monitorScheduling,
        createMonitorSchedulingProcessor({ scheduling, logger }),
        { connection: redis, concurrency: env.WORKER_CONCURRENCY, ...queuePrefix },
      ),
      createQueueWorker(QUEUE_NAMES.maintenance, createMaintenanceProcessor({ scheduling }), {
        connection: redis,
        concurrency: 1,
        ...queuePrefix,
      }),
    );
    for (const worker of workers) {
      worker.on("failed", (job, error) =>
        logger.error(
          {
            queue: worker.name,
            jobName: job?.name,
            jobId: job?.id,
            attempts: job?.attemptsMade,
            err: error,
          },
          "Job failed",
        ),
      );
      worker.on("error", (error) =>
        logger.error({ queue: worker.name, err: error }, "Worker error"),
      );
    }
    await Promise.all(workers.map((worker) => worker.waitUntilReady()));
  } catch (error) {
    health.close();
    await Promise.allSettled(workers.map((worker) => worker.close(true)));
    await queues.close().catch(() => undefined);
    redis.disconnect();
    await database.close();
    throw error;
  }

  logger.info(
    {
      queues: workers.map((worker) => worker.name),
      providers: providers.list().map((provider) => provider.id),
      concurrency: env.WORKER_CONCURRENCY,
      healthPort: (health.address() as AddressInfo).port,
    },
    "Worker ready",
  );
  if (providers.list().length === 0) {
    logger.warn({}, "No source providers registered: monitor runs will be recorded as failed");
  }

  let stopping: Promise<void> | undefined;
  return {
    healthPort: (health.address() as AddressInfo).port,
    stop() {
      stopping ??= (async () => {
        shuttingDown = true;
        // Workers finish their active jobs before closing.
        await Promise.allSettled(workers.map((worker) => worker.close()));
        await queues.close().catch(() => undefined);
        await new Promise<void>((resolve) => health.close(() => resolve()));
        await redis.quit().catch(() => redis.disconnect());
        await database.close();
      })();
      return stopping;
    },
  };
}
