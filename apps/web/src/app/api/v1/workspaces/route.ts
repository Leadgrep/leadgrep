import { ok, readJson, userRoute } from "@/server/api/handler";
import { createWorkspaceSchema } from "@leadgrep/validation";

export const GET = userRoute(async ({ user, container }) =>
  ok(await container.memberships.listUserWorkspaces(user.id)),
);

/** Creates a workspace owned by the current user (onboarding, or an additional workspace). */
export const POST = userRoute(async ({ request, user, container }) => {
  const input = createWorkspaceSchema.parse(await readJson(request));
  return ok(await container.workspaces.createWorkspace(user.id, input), 201);
});
