import type { Id, Monitor, MonitorRun, Page, PageRequest } from "@leadgrep/types";
import {
  createMonitorSchema,
  runMonitorSchema,
  updateMonitorSchema,
  type CreateMonitorInput,
  type RunMonitorInput,
  type UpdateMonitorInput,
} from "@leadgrep/validation";
import {
  hasSearchTerms,
  initialNextRunAt,
  rescheduleForInterval,
} from "../domain/monitor-schedule";
import { BooleanQuerySyntaxError, parseBooleanQuery } from "../domain/boolean-query";
import { BusinessValidationError, NotFoundError } from "../errors";
import type { MonitorListFilters, MonitorValues } from "../interfaces/repositories";
import { systemClock, type DiscoveryQueue, type ProviderLookup } from "../interfaces/services";
import type { CoreDependencies } from "./dependencies";

export interface MonitorServiceDependencies extends Pick<
  CoreDependencies,
  "repositories" | "clock"
> {
  /** Validates that selected platforms exist. Omit to accept any provider id. */
  providers?: ProviderLookup;
  /** Required for `runMonitorNow`. */
  queue?: DiscoveryQueue;
}

export function createMonitorService(deps: MonitorServiceDependencies) {
  const { monitors, projects, monitorRuns } = deps.repositories;
  const clock = deps.clock ?? systemClock;

  function assertKnownPlatforms(platforms: string[]): void {
    if (!deps.providers) return;
    const unknown = platforms.filter((id) => !deps.providers?.find(id));
    if (unknown.length > 0) {
      throw new BusinessValidationError(`Unknown provider: ${unknown.join(", ")}`, "platforms");
    }
  }

  function assertValidBooleanQuery(query: string | null | undefined): void {
    if (!query?.trim()) return;
    try {
      parseBooleanQuery(query);
    } catch (error) {
      if (error instanceof BooleanQuerySyntaxError) {
        throw new BusinessValidationError(
          `Invalid boolean query: ${error.message}`,
          "booleanQuery",
        );
      }
      throw error;
    }
  }

  async function requireMonitor(workspaceId: Id, monitorId: Id): Promise<Monitor> {
    const monitor = await monitors.findById(workspaceId, monitorId);
    if (!monitor) throw new NotFoundError("Monitor");
    return monitor;
  }

  async function applyChanges(
    workspaceId: Id,
    monitorId: Id,
    changes: Partial<Omit<MonitorValues, "projectId">>,
  ): Promise<Monitor> {
    const updated = await monitors.update(workspaceId, monitorId, changes);
    if (!updated) throw new NotFoundError("Monitor");
    return updated;
  }

  return {
    async createMonitor(workspaceId: Id, input: CreateMonitorInput): Promise<Monitor> {
      const data = createMonitorSchema.parse(input);
      if (!(await projects.findById(workspaceId, data.projectId))) {
        throw new NotFoundError("Project");
      }
      assertKnownPlatforms(data.platforms);
      assertValidBooleanQuery(data.booleanQuery);
      return monitors.create(workspaceId, {
        ...data,
        nextRunAt: initialNextRunAt(data.isActive, clock.now()),
      });
    },

    getMonitor: requireMonitor,

    listMonitors(
      workspaceId: Id,
      filters: MonitorListFilters,
      page: PageRequest,
    ): Promise<Page<Monitor>> {
      return monitors.list(workspaceId, filters, page);
    },

    async updateMonitor(
      workspaceId: Id,
      monitorId: Id,
      input: UpdateMonitorInput,
    ): Promise<Monitor> {
      const changes = updateMonitorSchema.parse(input);
      const current = await requireMonitor(workspaceId, monitorId);
      const merged = { ...current, ...changes };

      if (!hasSearchTerms(merged)) {
        throw new BusinessValidationError(
          "Add at least one keyword or a boolean query",
          "keywords",
        );
      }
      if (changes.platforms) assertKnownPlatforms(changes.platforms);
      assertValidBooleanQuery(changes.booleanQuery);

      const now = clock.now();
      let nextRunAt: Date | null | undefined;
      if (!merged.isActive) {
        nextRunAt = null;
      } else if (!current.isActive) {
        nextRunAt = now; // resumed through an update
      } else if (
        changes.pollingIntervalMinutes !== undefined &&
        changes.pollingIntervalMinutes !== current.pollingIntervalMinutes
      ) {
        nextRunAt = rescheduleForInterval(current.lastRunAt, merged.pollingIntervalMinutes, now);
      }

      return applyChanges(workspaceId, monitorId, {
        ...changes,
        ...(nextRunAt !== undefined ? { nextRunAt } : {}),
      });
    },

    async deleteMonitor(workspaceId: Id, monitorId: Id): Promise<void> {
      if (!(await monitors.delete(workspaceId, monitorId))) throw new NotFoundError("Monitor");
    },

    /** Stops scheduled runs. Idempotent. Manual runs remain possible. */
    async pauseMonitor(workspaceId: Id, monitorId: Id): Promise<Monitor> {
      await requireMonitor(workspaceId, monitorId);
      return applyChanges(workspaceId, monitorId, { isActive: false, nextRunAt: null });
    },

    /** Re-enables scheduled runs; the monitor becomes due immediately. Idempotent. */
    async resumeMonitor(workspaceId: Id, monitorId: Id): Promise<Monitor> {
      const monitor = await requireMonitor(workspaceId, monitorId);
      if (monitor.isActive) return monitor;
      return applyChanges(workspaceId, monitorId, { isActive: true, nextRunAt: clock.now() });
    },

    /**
     * Queues an immediate run. Allowed for paused monitors (an explicit user action).
     * `backfillDays` looks back that many days instead of from the last run (a one-off backfill;
     * the incremental cursor keeps moving forward).
     */
    async runMonitorNow(
      workspaceId: Id,
      monitorId: Id,
      input: RunMonitorInput = {},
    ): Promise<{ jobId: string; deduplicated: boolean }> {
      if (!deps.queue) throw new Error("runMonitorNow requires a DiscoveryQueue");
      const { backfillDays } = runMonitorSchema.parse(input);
      const monitor = await requireMonitor(workspaceId, monitorId);
      return deps.queue.enqueueMonitorRun({
        workspaceId,
        monitorId: monitor.id,
        trigger: "manual",
        ...(backfillDays ? { backfillDays } : {}),
      });
    },

    listMonitorRuns(
      workspaceId: Id,
      filters: { monitorId?: Id },
      page: PageRequest,
    ): Promise<Page<MonitorRun>> {
      return monitorRuns.list(workspaceId, filters, page);
    },

    async getMonitorRun(workspaceId: Id, runId: Id): Promise<MonitorRun> {
      const run = await monitorRuns.findById(workspaceId, runId);
      if (!run) throw new NotFoundError("Monitor run");
      return run;
    },
  };
}

export type MonitorService = ReturnType<typeof createMonitorService>;
