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
  requiredString,
  urlWithProtocol,
  type EnvSource,
} from "./shared";

/** Environment for the web application's server runtime (route handlers, server components). */
export const serverEnvSchema = z.object({
  NODE_ENV: nodeEnv,
  LOG_LEVEL: logLevel,
  APP_URL: urlWithProtocol(/^https?$/, "must be an http(s) URL, e.g. http://localhost:3000"),
  DATABASE_URL: databaseUrl,
  REDIS_URL: redisUrl,
  AUTH_SECRET: requiredString("is required").pipe(
    z.string().min(32, "must be at least 32 characters"),
  ),
  ENCRYPTION_KEY: encryptionKey,
  /** Lists the labelled mock provider so monitors can select it. Development only. */
  ENABLE_MOCK_PROVIDER: booleanFlag,
  ...aiConfig,
  ...providerConfig,
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function parseServerEnv(source: EnvSource = process.env): ServerEnv {
  return parseWith(serverEnvSchema, source, "server");
}

let cached: ServerEnv | undefined;

/** Validated server environment, parsed once from `process.env` on first use. */
export function getServerEnv(): ServerEnv {
  cached ??= parseServerEnv(process.env);
  return cached;
}
