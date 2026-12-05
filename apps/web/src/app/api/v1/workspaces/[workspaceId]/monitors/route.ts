import { ok, paged, queryOf, readJson, workspaceRoute } from "@/server/api/handler";
import { createMonitorSchema, idSchema, paginationSchema } from "@leadgrep/validation";
import { z } from "zod";

const listQuerySchema = paginationSchema.extend({
  projectId: idSchema.optional(),
  isActive: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === "true")),
});

/** `?projectId=…&isActive=true|false&page=…&pageSize=…` */
export const GET = workspaceRoute("workspace:read", async ({ request, workspaceId, container }) => {
  const { projectId, isActive, page, pageSize } = listQuerySchema.parse(queryOf(request));
  return paged(
    await container.monitors.listMonitors(workspaceId, { projectId, isActive }, { page, pageSize }),
  );
});

export const POST = workspaceRoute(
  "monitors:write",
  async ({ request, workspaceId, container }) => {
    const input = createMonitorSchema.parse(await readJson(request));
    return ok(await container.monitors.createMonitor(workspaceId, input), 201);
  },
);
