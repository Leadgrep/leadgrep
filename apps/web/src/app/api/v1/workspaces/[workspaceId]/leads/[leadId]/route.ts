import { ok, pathId, readJson, workspaceRoute } from "@/server/api/handler";
import { updateLeadSchema } from "@leadgrep/validation";

type Params = { workspaceId: string; leadId: string };

export const GET = workspaceRoute<Params>(
  "workspace:read",
  async ({ params, workspaceId, container }) =>
    ok(await container.leads.getLead(workspaceId, pathId(params.leadId, "Lead"))),
);

/** Changes the lead's pipeline status; recorded in the lead's history. */
export const PATCH = workspaceRoute<Params>(
  "leads:write",
  async ({ request, params, workspaceId, user, container }) => {
    const leadId = pathId(params.leadId, "Lead");
    const { status } = updateLeadSchema.parse(await readJson(request));
    return ok(await container.leads.updateLeadStatus(workspaceId, leadId, status, user.id));
  },
);
