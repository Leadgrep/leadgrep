import { noContent, ok, pathId, readJson, workspaceRoute } from "@/server/api/handler";
import { updateProjectSchema } from "@leadgrep/validation";

type Params = { workspaceId: string; projectId: string };

export const GET = workspaceRoute<Params>(
  "workspace:read",
  async ({ params, workspaceId, container }) =>
    ok(await container.projects.getProject(workspaceId, pathId(params.projectId, "Project"))),
);

export const PATCH = workspaceRoute<Params>(
  "projects:write",
  async ({ request, params, workspaceId, container }) => {
    const projectId = pathId(params.projectId, "Project");
    const input = updateProjectSchema.parse(await readJson(request));
    return ok(await container.projects.updateProject(workspaceId, projectId, input));
  },
);

/** Deletes the project with its monitors and leads. */
export const DELETE = workspaceRoute<Params>(
  "projects:write",
  async ({ params, workspaceId, container }) => {
    await container.projects.deleteProject(workspaceId, pathId(params.projectId, "Project"));
    return noContent();
  },
);
