import { noContent, ok, readJson, workspaceRoute } from "@/server/api/handler";
import { connectProviderSchema } from "@leadgrep/validation";

type Params = { workspaceId: string; providerId: string };

/** Stores (replaces) the provider's credentials, encrypted. The response never contains them. */
export const PUT = workspaceRoute<Params>(
  "providers:manage",
  async ({ request, params, workspaceId, container }) => {
    const input = connectProviderSchema.parse(await readJson(request));
    return ok(await container.credentials.connect(workspaceId, params.providerId, input));
  },
);

export const DELETE = workspaceRoute<Params>(
  "providers:manage",
  async ({ params, workspaceId, container }) => {
    await container.credentials.disconnect(workspaceId, params.providerId);
    return noContent();
  },
);
