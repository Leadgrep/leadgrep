import { z } from "zod";
import {
  aiConfig,
  booleanFlag,
  databaseUrl,
  encryptionKey,
  logLevel,
  nodeEnv,
  parseWith,
  providerConfig,
  redisUrl,
  type EnvSource,
} from "./shared";

const positiveInt = (fallback: number, max: number) =>
  z
    .preprocess(
      (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
      z.coerce.number().int().min(1).max(max).optional(),
    )
    .transform((value) => value ?? fallback);

/** Environment for the background worker. No auth secret: the worker never handles sessions. */
export const workerEnvSchema = z.object({
  NODE_ENV: nodeEnv,
  LOG_LEVEL: logLevel,
  DATABASE_URL: databaseUrl,
  REDIS_URL: redisUrl,
  ENCRYPTION_KEY: encryptionKey,
  /** Max concurrent jobs per queue processor. */
  WORKER_CONCURRENCY: positiveInt(5, 50),
  /** Port for the worker's HTTP health endpoint. */
  WORKER_HEALTH_PORT: positiveInt(3001, 65535),
  /** Registers the labelled mock provider (fake posts). Development only; refused in production. */
  ENABLE_MOCK_PROVIDER: booleanFlag,
  ...aiConfig,
  ...providerConfig,
});

export type WorkerEnv = z.infer<typeof workerEnvSchema>;

export function parseWorkerEnv(source: EnvSource = process.env): WorkerEnv {
  return parseWith(workerEnvSchema, source, "worker");
}

let cached: WorkerEnv | undefined;

/** Validated worker environment, parsed once from `process.env` on first use. */
export function getWorkerEnv(): WorkerEnv {
  cached ??= parseWorkerEnv(process.env);
  return cached;
}
