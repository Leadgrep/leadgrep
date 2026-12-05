import { ok, pathId, workspaceRoute } from "@/server/api/handler";

/** Re-enables scheduled runs; the monitor becomes due immediately (idempotent). */
export const POST = workspaceRoute<{ workspaceId: string; monitorId: string }>(
  "monitors:write",
  async ({ params, workspaceId, container }) =>
    ok(await container.monitors.resumeMonitor(workspaceId, pathId(params.monitorId, "Monitor"))),
);
