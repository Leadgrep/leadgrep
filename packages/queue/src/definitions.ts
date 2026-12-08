import type { JobsOptions } from "bullmq";

/** Redis key prefix for every LeadGrep queue (lets LeadGrep share a Redis instance). */
export const QUEUE_PREFIX = "leadgrep";

/** Queue names. Kept free of `:` (BullMQ uses it as the key separator). */
export const QUEUE_NAMES = {
  /** Scheduler ticks and per-monitor run dispatch. */
  monitorScheduling: "monitor-scheduling",
  /** One job per (monitor run, provider): fetch posts from a provider. */
  providerSearch: "provider-search",
  // Reserved for splitting the pipeline into stages later. Nothing sends jobs to these yet: the
  // whole pipeline (search, filter, scoring, storage) runs in one provider-search job.
  postNormalization: "post-normalization",
  intentScoring: "intent-scoring",
  leadEnrichment: "lead-enrichment",
  /** Periodic housekeeping. */
  maintenance: "maintenance",
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

export const JOB_NAMES = {
  scheduleDueMonitors: "schedule-due-monitors",
  dispatchMonitorRun: "dispatch-monitor-run",
  searchProvider: "search-provider",
  failStaleRuns: "fail-stale-runs",
} as const;

export type JobName = (typeof JOB_NAMES)[keyof typeof JOB_NAMES];

/** Job scheduler ids (stable, so re-registering on every worker start is idempotent). */
export const SCHEDULER_IDS = {
  monitorTick: "monitor-scheduler-tick",
  staleRunCleanup: "maintenance-fail-stale-runs",
} as const;

const DAY_SECONDS = 24 * 60 * 60;

/**
 * Defaults for every job: 3 attempts with exponential backoff (5s, 10s…), keep completed jobs
 * for a day and failed jobs for a week (bounded by count) so Redis memory stays flat.
 */
export const DEFAULT_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 5_000 },
  removeOnComplete: { age: DAY_SECONDS, count: 1_000 },
  removeOnFail: { age: 7 * DAY_SECONDS, count: 5_000 },
} satisfies JobsOptions;
