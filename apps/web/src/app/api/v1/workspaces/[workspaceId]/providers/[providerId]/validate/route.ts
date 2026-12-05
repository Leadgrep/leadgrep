import { ok, workspaceRoute } from "@/server/api/handler";

/** Checks the stored credentials against the provider and records the result. */
export const POST = workspaceRoute<{ workspaceId: string; providerId: string }>(
  "providers:manage",
  async ({ params, workspaceId, container }) =>
    ok(await container.credentials.validate(workspaceId, params.providerId)),
);
