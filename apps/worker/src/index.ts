import { EnvValidationError, getWorkerEnv } from "@leadgrep/env";
import { logger } from "./logger";
import { startWorker, type RunningWorker } from "./worker";

/** Force exit if graceful shutdown (waiting for active jobs) takes longer than this. */
const SHUTDOWN_TIMEOUT_MS = 30_000;

async function main(): Promise<void> {
  const env = getWorkerEnv();
  logger.level = env.LOG_LEVEL;
  logger.info({ node: process.version, env: env.NODE_ENV }, "LeadGrep worker starting");

  // Signal handlers are installed before startup so a signal during startup still exits cleanly.
  const state: { running?: RunningWorker } = {};
  let shuttingDown = false;

  const shutdown = (signal: NodeJS.Signals): void => {
    if (shuttingDown) {
      logger.warn({ signal }, "Second signal received, exiting immediately");
      process.exit(1);
    }
    shuttingDown = true;
    logger.info({ signal }, "Shutting down: waiting for active jobs");
    const timer = setTimeout(() => {
      logger.error({ timeoutMs: SHUTDOWN_TIMEOUT_MS }, "Graceful shutdown timed out");
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    timer.unref();

    void (state.running?.stop() ?? Promise.resolve()).then(
      () => {
        logger.info({}, "LeadGrep worker stopped");
        process.exit(0);
      },
      (error: unknown) => {
        logger.error({ err: error }, "Error during shutdown");
        process.exit(1);
      },
    );
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  state.running = await startWorker({ env, logger });
}

main().catch((error: unknown) => {
  if (error instanceof EnvValidationError) {
    // The message lists invalid variable names only, never their values.
    logger.fatal({}, error.message);
  } else {
    logger.fatal({ err: error }, "LeadGrep worker failed to start");
  }
  process.exit(1);
});
