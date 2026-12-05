import { ok, pathId, workspaceRoute } from "@/server/api/handler";

export const GET = workspaceRoute<{ workspaceId: string; leadId: string }>(
  "workspace:read",
  async ({ params, workspaceId, container }) =>
    ok(await container.leads.getLeadHistory(workspaceId, pathId(params.leadId, "Lead"))),
);
