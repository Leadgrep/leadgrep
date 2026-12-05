import { ok, pathId, workspaceRoute } from "@/server/api/handler";

/** Stops scheduled runs (idempotent). */
export const POST = workspaceRoute<{ workspaceId: string; monitorId: string }>(
  "monitors:write",
  async ({ params, workspaceId, container }) =>
    ok(await container.monitors.pauseMonitor(workspaceId, pathId(params.monitorId, "Monitor"))),
);
