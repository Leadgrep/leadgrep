import { ok, paged, queryOf, readJson, workspaceRoute } from "@/server/api/handler";
import { createProjectSchema, paginationSchema } from "@leadgrep/validation";

export const GET = workspaceRoute("workspace:read", async ({ request, workspaceId, container }) =>
  paged(
    await container.projects.listProjects(workspaceId, paginationSchema.parse(queryOf(request))),
  ),
);

export const POST = workspaceRoute(
  "projects:write",
  async ({ request, workspaceId, container }) => {
    const input = createProjectSchema.parse(await readJson(request));
    return ok(await container.projects.createProject(workspaceId, input), 201);
  },
);
