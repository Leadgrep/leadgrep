import { ok, workspaceRoute } from "@/server/api/handler";
import { listProviderSettings } from "@/server/providers";

/** Every available provider with setup metadata and this workspace's connection state. */
export const GET = workspaceRoute("workspace:read", async ({ workspaceId, container }) =>
  ok(await listProviderSettings(container, workspaceId)),
);
