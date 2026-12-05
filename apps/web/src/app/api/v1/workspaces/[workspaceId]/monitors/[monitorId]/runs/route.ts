import { paged, pathId, queryOf, workspaceRoute } from "@/server/api/handler";
import { paginationSchema } from "@leadgrep/validation";

/** Run history for one monitor, newest first. */
export const GET = workspaceRoute<{ workspaceId: string; monitorId: string }>(
  "workspace:read",
  async ({ request, params, workspaceId, container }) => {
    const monitor = await container.monitors.getMonitor(
      workspaceId,
      pathId(params.monitorId, "Monitor"),
    );
    const page = paginationSchema.parse(queryOf(request));
    return paged(
      await container.monitors.listMonitorRuns(workspaceId, { monitorId: monitor.id }, page),
    );
  },
);
