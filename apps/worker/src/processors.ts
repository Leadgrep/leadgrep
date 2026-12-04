import type { DiscoveryService, Logger, SchedulingService } from "@leadgrep/core";
import {
  InvalidJobPayloadError,
  isJobName,
  JOB_NAMES,
  parseJobPayload,
  UnrecoverableError,
  type Job,
} from "@leadgrep/queue";

/** Validates the job name/payload. Invalid jobs fail permanently instead of being retried. */
function payloadOf<N extends Parameters<typeof parseJobPayload>[0]>(job: Job, expected: N) {
  try {
    return parseJobPayload(expected, job.data);
  } catch (error) {
    if (error instanceof InvalidJobPayloadError) throw new UnrecoverableError(error.message);
    throw error;
  }
}

function unknownJob(job: Job): never {
  throw new UnrecoverableError(
    isJobName(job.name)
      ? `Job "${job.name}" is not handled by this queue`
      : `Unknown job "${job.name}"`,
  );
}

/** `monitor-scheduling` queue: scheduler ticks and per-monitor run dispatch. */
export function createMonitorSchedulingProcessor(deps: {
  scheduling: Pick<SchedulingService, "scheduleDueMonitors" | "dispatchMonitorRun">;
  logger: Logger;
  /** Max monitors enqueued per tick. */
  batchSize?: number;
}) {
  return async (job: Job): Promise<unknown> => {
    switch (job.name) {
      case JOB_NAMES.scheduleDueMonitors: {
        payloadOf(job, JOB_NAMES.scheduleDueMonitors);
        return deps.scheduling.scheduleDueMonitors(deps.batchSize ?? 100);
      }
      case JOB_NAMES.dispatchMonitorRun: {
        const payload = payloadOf(job, JOB_NAMES.dispatchMonitorRun);
        const result = await deps.scheduling.dispatchMonitorRun(payload);
        deps.logger.info(
          { monitorId: payload.monitorId, trigger: payload.trigger, result },
          "Dispatched monitor run",
        );
        return result;
      }
      default:
        return unknownJob(job);
    }
  };
}

/** `maintenance` queue: periodic housekeeping. */
export function createMaintenanceProcessor(deps: {
  scheduling: Pick<SchedulingService, "failStaleRuns">;
}) {
  return async (job: Job): Promise<unknown> => {
    switch (job.name) {
      case JOB_NAMES.failStaleRuns: {
        payloadOf(job, JOB_NAMES.failStaleRuns);
        return { failedRuns: await deps.scheduling.failStaleRuns() };
      }
      default:
        return unknownJob(job);
    }
  };
}

/** Whether this attempt is the job's last (BullMQ increments `attemptsMade` after a failure). */
export function isFinalAttempt(job: Pick<Job, "attemptsMade" | "opts">): boolean {
  return job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
}

/**
 * `provider-search` queue: runs the discovery pipeline for one (monitor run, provider).
 * Transient errors are thrown (BullMQ retries with backoff); permanent errors and the final attempt
 * resolve with a failed run instead.
 */
export function createProviderSearchProcessor(deps: {
  discovery: Pick<DiscoveryService, "runProviderSearch">;
}) {
  return async (job: Job): Promise<unknown> => {
    if (job.name !== JOB_NAMES.searchProvider) return unknownJob(job);
    const payload = payloadOf(job, JOB_NAMES.searchProvider);
    return deps.discovery.runProviderSearch(payload, { finalAttempt: isFinalAttempt(job) });
  };
}

/**
 * `provider-search` jobs can end for good without the processor finishing their run: the worker
 * crashed or was killed mid-search and the job then stalled too often, or the processor threw on
 * its last attempt. The run would stay "running" until the stale-run cleanup, so mark it failed.
 * Failures that will be retried (`finishedOn` unset) are left alone.
 */
export function createProviderSearchFailureHandler(deps: {
  discovery: Pick<DiscoveryService, "abandonRun">;
  logger: Logger;
}) {
  return async (job: Pick<Job, "name" | "data" | "finishedOn"> | undefined): Promise<void> => {
    if (!job || job.name !== JOB_NAMES.searchProvider || typeof job.finishedOn !== "number") return;
    let payload;
    try {
      payload = parseJobPayload(JOB_NAMES.searchProvider, job.data);
    } catch {
      return; // Invalid payload: there is no run to fix.
    }
    try {
      await deps.discovery.abandonRun(payload);
    } catch (error) {
      deps.logger.error(
        { runId: payload.runId, err: error },
        "Could not mark interrupted run as failed",
      );
    }
  };
}
