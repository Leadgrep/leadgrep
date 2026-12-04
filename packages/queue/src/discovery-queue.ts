import type { DiscoveryQueue } from "@leadgrep/core";
import type { Queue } from "bullmq";
import { JOB_NAMES } from "./definitions";
import { parseJobPayload } from "./payloads";

/** De-duplication key: at most one pending run per monitor. */
export function monitorRunDeduplicationId(monitorId: string): string {
  return `monitor-run-${monitorId}`;
}

/** Job id for a provider search: one job per run, so re-enqueueing a run is idempotent. */
export function providerSearchJobId(runId: string): string {
  return `provider-search-${runId}`;
}

/**
 * BullMQ implementation of the core `DiscoveryQueue` port.
 *
 * A monitor run is de-duplicated until the pending job completes or fails: scheduling ticks and
 * "run now" clicks while a run is waiting return the existing job instead of adding another.
 */
export function createDiscoveryQueue(queues: {
  monitorScheduling: Queue;
  providerSearch: Queue;
}): DiscoveryQueue {
  return {
    async enqueueMonitorRun(job) {
      const data = parseJobPayload(JOB_NAMES.dispatchMonitorRun, job);
      const jobId = crypto.randomUUID();
      const added = await queues.monitorScheduling.add(JOB_NAMES.dispatchMonitorRun, data, {
        jobId,
        deduplication: { id: monitorRunDeduplicationId(data.monitorId) },
        // Manual runs jump ahead of scheduled ones (lower number = higher priority).
        priority: data.trigger === "manual" ? 1 : 10,
      });
      const resultId = added.id ?? jobId;
      return { jobId: resultId, deduplicated: resultId !== jobId };
    },

    async enqueueProviderSearch(job) {
      const data = parseJobPayload(JOB_NAMES.searchProvider, job);
      const added = await queues.providerSearch.add(JOB_NAMES.searchProvider, data, {
        jobId: providerSearchJobId(data.runId),
      });
      return { jobId: added.id ?? providerSearchJobId(data.runId) };
    },
  };
}
