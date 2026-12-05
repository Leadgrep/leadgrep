import { noContent, ok, pathId, readJson, workspaceRoute } from "@/server/api/handler";
import { updateMonitorSchema } from "@leadgrep/validation";

type Params = { workspaceId: string; monitorId: string };

export const GET = workspaceRoute<Params>(
  "workspace:read",
  async ({ params, workspaceId, container }) =>
    ok(await container.monitors.getMonitor(workspaceId, pathId(params.monitorId, "Monitor"))),
);

export const PATCH = workspaceRoute<Params>(
  "monitors:write",
  async ({ request, params, workspaceId, container }) => {
    const monitorId = pathId(params.monitorId, "Monitor");
    const input = updateMonitorSchema.parse(await readJson(request));
    return ok(await container.monitors.updateMonitor(workspaceId, monitorId, input));
  },
);

export const DELETE = workspaceRoute<Params>(
  "monitors:write",
  async ({ params, workspaceId, container }) => {
    await container.monitors.deleteMonitor(workspaceId, pathId(params.monitorId, "Monitor"));
    return noContent();
  },
);
