import { enforceRateLimit, ok, readJson, workspaceRoute } from "@/server/api/handler";
import { saveWorkspaceAISchema } from "@leadgrep/validation";

type Params = { workspaceId: string };

/** Which AI key the workspace uses (its own or the server's) and with which model. Never the key. */
export const GET = workspaceRoute<Params>("workspace:read", async ({ workspaceId, container }) =>
  ok(await container.workspaceAI.getSummary(workspaceId)),
);

/**
 * Sets the workspace's own AI key: verified with a minimal request to the provider, then stored
 * encrypted. A key that fails verification is not saved (422 with the provider's message).
 */
export const PUT = workspaceRoute<Params>(
  "providers:manage",
  async ({ request, workspaceId, user, container }) => {
    const input = saveWorkspaceAISchema.parse(await readJson(request));
    // Verification is a paid AI request.
    await enforceRateLimit(container, container.aiRateLimiter, user.id);
    return ok(await container.workspaceAI.saveKey(workspaceId, input));
  },
);

/** Removes the workspace's key; the server's key (if any) applies again. */
export const DELETE = workspaceRoute<Params>(
  "providers:manage",
  async ({ workspaceId, container }) => ok(await container.workspaceAI.removeKey(workspaceId)),
);
