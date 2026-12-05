import { ok, userRoute } from "@/server/api/handler";

/** The signed-in user and the workspaces they belong to. */
export const GET = userRoute(async ({ user, container }) =>
  ok({
    user: { id: user.id, name: user.name, email: user.email },
    workspaces: await container.memberships.listUserWorkspaces(user.id),
  }),
);
