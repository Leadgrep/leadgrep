import { NO_AI_KEY_MESSAGE } from "@leadgrep/core";
import { ApiError } from "@/server/api/errors";
import { enforceRateLimit, ok, pathId, workspaceRoute } from "@/server/api/handler";

type Params = { workspaceId: string; leadId: string };

/**
 * Drafts a reply to the lead with the server's AI provider and stores it as the lead's suggested
 * reply. Nothing is posted: the user copies the draft and posts it themselves.
 */
export const POST = workspaceRoute<Params>(
  "leads:write",
  async ({ params, workspaceId, user, container }) => {
    const leadId = pathId(params.leadId, "Lead");
    if (!(await container.leads.canGenerateReplies(workspaceId))) {
      throw new ApiError(503, "ai_not_configured", NO_AI_KEY_MESSAGE);
    }
    await enforceRateLimit(container, container.aiRateLimiter, user.id);
    return ok(await container.leads.generateReply(workspaceId, leadId, user.id));
  },
);
