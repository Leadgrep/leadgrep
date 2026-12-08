import type { AddressInfo } from "node:net";
import {
  createAIServiceFactory,
  createServerAIServices,
  describeAIConfiguration,
} from "@leadgrep/ai";
import {
  createCredentialResolver,
  createDiscoveryService,
  createSchedulingService,
  createWorkspaceAIService,
  type AIResolver,
  type AIServiceFactory,
  type Logger,
} from "@leadgrep/core";
import { createDatabase, createRepositories, createUnitOfWork, sql } from "@leadgrep/database";
import type { WorkerEnv } from "@leadgrep/env";
import {
  createBuiltinProviderRegistry,
  createServerProviderCredentials,
  type ProviderRegistry,
} from "@leadgrep/providers";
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
import {
  createMaintenanceProcessor,
  createMonitorSchedulingProcessor,
  createProviderSearchFailureHandler,
  createProviderSearchProcessor,
} from "./processors";

export interface RunningWorker {
  /** Port the health server listens on. */
  healthPort: number;
  /** Stops accepting jobs, waits for active jobs, then closes all connections. Idempotent. */
  stop(): Promise<void>;
}

export interface StartWorkerOptions {
  env: Pick<
    WorkerEnv,
    | "NODE_ENV"
    | "DATABASE_URL"
    | "REDIS_URL"
    | "ENCRYPTION_KEY"
    | "WORKER_CONCURRENCY"
    | "WORKER_HEALTH_PORT"
    | "ENABLE_MOCK_PROVIDER"
    | "AI_PROVIDER"
    | "AI_MODEL"
    | "GEMINI_API_KEY"
    | "OPENAI_API_KEY"
  > &
    Partial<
      Pick<
        WorkerEnv,
        | "TWITTER_API_PROVIDER"
        | "TWITTER_API_KEY"
        | "SOCIALDATA_API_KEY"
        | "TWEX_API_KEY"
        | "REDDIT_API_PROVIDER"
        | "REDDIT_API_KEY"
        | "SOCIALCRAWL_API_TOKEN"
      >
    >;
  logger: Logger;
  /** Source providers. Default: the built-in registry (plus the mock when enabled). */
  providers?: ProviderRegistry;
  /**
   * AI per workspace. Default: the workspace's own key, else the AI_* environment's;
   * `null` disables scoring.
   */
  ai?: AIResolver | null;
  /** Builds AI clients for a key. Default: the real Gemini/OpenAI adapters. */
  aiFactory?: AIServiceFactory;
  /** Redis key prefix override (tests). */
  queuePrefix?: string;
  /** Scheduler tick interval override (tests). */
  monitorTickEveryMs?: number;
}

export async function startWorker(options: StartWorkerOptions): Promise<RunningWorker> {
  const { env, logger } = options;
  if (env.ENABLE_MOCK_PROVIDER && env.NODE_ENV === "production") {
    throw new Error("ENABLE_MOCK_PROVIDER must not be enabled when NODE_ENV=production");
  }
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
  const providers =
    options.providers ?? createBuiltinProviderRegistry({ enableMock: env.ENABLE_MOCK_PROVIDER });
  // Workspace credentials first (the provider's own key, then a shared account key such as
  // SocialCrawl's), then keys set for the whole installation in the environment.
  const credentials = createCredentialResolver({
    repositories,
    cipher,
    fallback: createServerProviderCredentials(env),
    accountOf: (providerId) => providers.find(providerId)?.credentialAccount,
  });
  const aiFactory = options.aiFactory ?? createAIServiceFactory();
  const ai =
    options.ai === undefined
      ? createWorkspaceAIService({
          repositories,
          cipher,
          factory: aiFactory,
          server: createServerAIServices(env, aiFactory),
          logger,
        }).resolver
      : (options.ai ?? undefined);

  const scheduling = createSchedulingService({
    repositories,
    queue: createDiscoveryQueue(queues),
    providers,
    credentials,
    logger,
  });
  const discovery = createDiscoveryService({
    repositories,
    unitOfWork: createUnitOfWork(database.db),
    providers,
    credentials,
    ai,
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
      createQueueWorker(QUEUE_NAMES.providerSearch, createProviderSearchProcessor({ discovery }), {
        connection: redis,
        concurrency: env.WORKER_CONCURRENCY,
        ...queuePrefix,
      }),
      createQueueWorker(QUEUE_NAMES.maintenance, createMaintenanceProcessor({ scheduling }), {
        connection: redis,
        concurrency: 1,
        ...queuePrefix,
      }),
    );
    const onProviderSearchFailed = createProviderSearchFailureHandler({ discovery, logger });
    for (const worker of workers) {
      if (worker.name === QUEUE_NAMES.providerSearch) {
        worker.on("failed", (job) => void onProviderSearchFailed(job));
      }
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
  const serverAIStatus = describeAIConfiguration(env);
  if (!ai) {
    logger.warn({}, "AI scoring disabled: matching posts are stored as unscored leads");
  } else if (serverAIStatus.configured) {
    logger.info(
      { provider: serverAIStatus.provider, model: serverAIStatus.model },
      "AI intent scoring enabled (server key; workspaces may use their own)",
    );
  } else {
    logger.warn(
      { provider: serverAIStatus.provider, reason: serverAIStatus.reason },
      "No server AI key: only workspaces with their own AI key get scored leads",
    );
  }
  if (providers.has("mock")) {
    logger.warn({}, "Mock provider enabled: it generates FAKE posts labelled [MOCK DATA]");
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
