import type { Id, MonitorRunStatus, ProviderId } from "@leadgrep/types";
import { addMinutes, nextRunAfterDispatch } from "../domain/monitor-schedule";

/** Queued/running runs older than this are considered lost. */
export const STALE_RUN_MINUTES = 6 * 60;
import { noopEventPublisher, type EventPublisher } from "../events/domain-events";
import type { Repositories } from "../interfaces/repositories";
import {
  noopLogger,
  systemClock,
  type Clock,
  type CredentialResolver,
  type DiscoveryQueue,
  type Logger,
  type MonitorRunJob,
  type ProviderLookup,
} from "../interfaces/services";

export interface SchedulingServiceDependencies {
  repositories: Pick<Repositories, "monitors" | "monitorRuns">;
  queue: DiscoveryQueue;
  providers: ProviderLookup;
  credentials: CredentialResolver;
  clock?: Clock;
  events?: EventPublisher;
  logger?: Logger;
}

export interface DispatchedRun {
  provider: ProviderId;
  runId: Id;
  status: MonitorRunStatus;
  reason?: string;
}

export type DispatchResult =
  | { status: "dispatched"; runs: DispatchedRun[] }
  | { status: "skipped"; reason: "monitor_not_found" | "monitor_paused" };

/**
 * Discovery scheduling:
 * 1. `scheduleDueMonitors` (periodic tick) enqueues a run for every due active monitor.
 * 2. `dispatchMonitorRun` (per run) creates one `monitor_runs` row per provider and enqueues one
 *    provider-search job each, so a failing or unconfigured provider never blocks the others.
 */
export function createSchedulingService(deps: SchedulingServiceDependencies) {
  const { monitors, monitorRuns } = deps.repositories;
  const clock = deps.clock ?? systemClock;
  const events = deps.events ?? noopEventPublisher;
  const logger = deps.logger ?? noopLogger;

  async function recordFailedRun(
    job: MonitorRunJob,
    provider: ProviderId,
    reason: string,
  ): Promise<DispatchedRun> {
    const now = clock.now();
    const run = await monitorRuns.create({
      monitorId: job.monitorId,
      workspaceId: job.workspaceId,
      provider,
      status: "failed",
      errorMessage: reason,
      completedAt: now,
    });
    await events.publish({
      type: "monitor_run.finished",
      workspaceId: job.workspaceId,
      monitorId: job.monitorId,
      runId: run.id,
      provider,
      status: "failed",
      leadsCreated: 0,
      occurredAt: now,
    });
    return { provider, runId: run.id, status: "failed", reason };
  }

  return {
    /** Enqueues runs for due monitors. Per-monitor failures are logged and retried on the next tick. */
    async scheduleDueMonitors(limit = 100): Promise<{ scheduled: number; failed: number }> {
      const now = clock.now();
      const due = await monitors.findDue(now, limit);
      let scheduled = 0;
      let failed = 0;

      for (const monitor of due) {
        try {
          // Enqueue first: if this fails, nextRunAt is not advanced and the next tick retries.
          await deps.queue.enqueueMonitorRun({
            workspaceId: monitor.workspaceId,
            monitorId: monitor.id,
            trigger: "scheduled",
          });
          await monitors.recordRunScheduled(monitor.workspaceId, monitor.id, {
            lastRunAt: now,
            nextRunAt: nextRunAfterDispatch(monitor, now),
          });
          scheduled += 1;
        } catch (error) {
          failed += 1;
          logger.error({ err: error, monitorId: monitor.id }, "Failed to schedule monitor run");
        }
      }
      if (due.length > 0) logger.info({ scheduled, failed }, "Scheduled due monitors");
      return { scheduled, failed };
    },

    async dispatchMonitorRun(job: MonitorRunJob): Promise<DispatchResult> {
      const monitor = await monitors.findById(job.workspaceId, job.monitorId);
      if (!monitor) return { status: "skipped", reason: "monitor_not_found" };
      if (job.trigger === "scheduled" && !monitor.isActive) {
        return { status: "skipped", reason: "monitor_paused" };
      }

      if (job.trigger === "manual") {
        await monitors.recordRunScheduled(job.workspaceId, job.monitorId, {
          lastRunAt: clock.now(),
          nextRunAt: monitor.nextRunAt,
        });
      }

      const runs: DispatchedRun[] = [];
      for (const providerId of monitor.platforms) {
        const provider = deps.providers.find(providerId);
        if (!provider) {
          runs.push(
            await recordFailedRun(
              job,
              providerId,
              `Provider "${providerId}" is not available in this installation`,
            ),
          );
          continue;
        }
        if (provider.requiresCredentials) {
          const credentials = await deps.credentials.resolve(job.workspaceId, providerId);
          if (!credentials?.apiKey) {
            runs.push(
              await recordFailedRun(
                job,
                providerId,
                `${provider.displayName} is not configured. Add credentials in provider settings.`,
              ),
            );
            continue;
          }
        }

        const run = await monitorRuns.create({
          monitorId: job.monitorId,
          workspaceId: job.workspaceId,
          provider: providerId,
          status: "queued",
        });
        try {
          await deps.queue.enqueueProviderSearch({
            workspaceId: job.workspaceId,
            monitorId: job.monitorId,
            runId: run.id,
            provider: providerId,
            trigger: job.trigger,
            ...(job.backfillDays ? { backfillDays: job.backfillDays } : {}),
          });
          runs.push({ provider: providerId, runId: run.id, status: "queued" });
        } catch (error) {
          logger.error(
            { err: error, runId: run.id, provider: providerId },
            "Failed to enqueue provider search",
          );
          await monitorRuns.update(job.workspaceId, run.id, {
            status: "failed",
            errorMessage: "Could not enqueue the provider search",
            completedAt: clock.now(),
          });
          runs.push({
            provider: providerId,
            runId: run.id,
            status: "failed",
            reason: "enqueue_failed",
          });
        }
      }

      return { status: "dispatched", runs };
    },

    /**
     * Marks runs that never finished (e.g. the worker crashed or the job was lost) as failed, so
     * run history does not show them as in progress forever.
     */
    async failStaleRuns(maxAgeMinutes = STALE_RUN_MINUTES): Promise<number> {
      const now = clock.now();
      const failed = await monitorRuns.failStale(
        addMinutes(now, -maxAgeMinutes),
        `Run did not finish within ${maxAgeMinutes} minutes`,
        now,
      );
      if (failed > 0) logger.warn({ failed }, "Marked stale monitor runs as failed");
      return failed;
    },
  };
}

export type SchedulingService = ReturnType<typeof createSchedulingService>;
