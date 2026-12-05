import { ok, pathId, workspaceRoute } from "@/server/api/handler";

/**
 * Queues an immediate run (also for paused monitors). Clicking again while a run is waiting
 * returns the pending job (`deduplicated: true`) instead of queueing another.
 */
export const POST = workspaceRoute<{ workspaceId: string; monitorId: string }>(
  "monitors:run",
  async ({ params, workspaceId, container }) =>
    ok(
      await container.monitors.runMonitorNow(workspaceId, pathId(params.monitorId, "Monitor")),
      202,
    ),
);
