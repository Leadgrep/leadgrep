import { logger } from "./logger";

/**
 * Worker entry point.
 * Queue processors and schedulers are registered here in a later phase
 * (see docs/implementation-status.md). For now the process boots, logs,
 * and shuts down gracefully so deployment wiring can be verified.
 */
async function main(): Promise<void> {
  logger.info({ node: process.version }, "LeadGrep worker started");

  const keepAlive = setInterval(() => undefined, 60_000);

  let shuttingDown = false;
  const shutdown = (signal: NodeJS.Signals): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, "Shutting down LeadGrep worker");
    clearInterval(keepAlive);
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((error: unknown) => {
  logger.fatal({ err: error }, "LeadGrep worker failed to start");
  process.exit(1);
});
