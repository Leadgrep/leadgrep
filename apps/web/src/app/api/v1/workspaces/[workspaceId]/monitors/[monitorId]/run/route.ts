import { ok, pathId, readJson, workspaceRoute } from "@/server/api/handler";

/**
 * Queues an immediate run (also for paused monitors). Clicking again while a run is waiting
 * returns the pending job (`deduplicated: true`) instead of queueing another.
 *
 * Optional JSON body `{ "backfillDays": 1-30 }`: a one-off backfill that looks back that many days
 * instead of from the last run.
 */
export const POST = workspaceRoute<{ workspaceId: string; monitorId: string }>(
  "monitors:run",
  async ({ request, params, workspaceId, container }) => {
    const input = request.headers.get("content-type") ? await readJson(request) : {};
    return ok(
      await container.monitors.runMonitorNow(
        workspaceId,
        pathId(params.monitorId, "Monitor"),
        input as { backfillDays?: number },
      ),
      202,
    );
  },
);
