import type { Queue } from "bullmq";
import { JOB_NAMES, SCHEDULER_IDS } from "./definitions";

export interface JobSchedulerOptions {
  /** How often due monitors are checked. Default: every 60 seconds. */
  monitorTickEveryMs?: number;
  /** Cron pattern (UTC) for stale-run cleanup. Default: every hour at minute 17. */
  staleRunCleanupPattern?: string;
}

/**
 * Registers the repeatable jobs that drive discovery. Uses `upsertJobScheduler`, so calling it on
 * every worker start (or from several workers) keeps exactly one scheduler per id.
 */
export async function registerJobSchedulers(
  queues: { monitorScheduling: Queue; maintenance: Queue },
  options: JobSchedulerOptions = {},
): Promise<void> {
  await queues.monitorScheduling.upsertJobScheduler(
    SCHEDULER_IDS.monitorTick,
    { every: options.monitorTickEveryMs ?? 60_000 },
    {
      name: JOB_NAMES.scheduleDueMonitors,
      data: {},
      // A tick is cheap and the next one is never far away: don't retry, keep little history.
      opts: { attempts: 1, removeOnComplete: { count: 10 }, removeOnFail: { count: 50 } },
    },
  );
  await queues.maintenance.upsertJobScheduler(
    SCHEDULER_IDS.staleRunCleanup,
    { pattern: options.staleRunCleanupPattern ?? "17 * * * *", tz: "UTC" },
    {
      name: JOB_NAMES.failStaleRuns,
      data: {},
      opts: { attempts: 2, removeOnComplete: { count: 10 }, removeOnFail: { count: 50 } },
    },
  );
}
