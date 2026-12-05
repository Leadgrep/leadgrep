import { ok, readJson, workspaceRoute } from "@/server/api/handler";
import { permissionsForRole } from "@leadgrep/auth";
import { updateWorkspaceSchema } from "@leadgrep/validation";

export const GET = workspaceRoute(
  "workspace:read",
  async ({ workspaceId, membership, container }) =>
    ok({
      workspace: await container.workspaces.getWorkspace(workspaceId),
      role: membership.role,
      permissions: permissionsForRole(membership.role),
    }),
);

export const PATCH = workspaceRoute(
  "workspace:update",
  async ({ request, workspaceId, container }) => {
    const input = updateWorkspaceSchema.parse(await readJson(request));
    return ok(await container.workspaces.updateWorkspace(workspaceId, input));
  },
);
