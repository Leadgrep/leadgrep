import type { Logger, SchedulingService } from "@leadgrep/core";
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
