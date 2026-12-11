import { paged, queryOf, workspaceRoute } from "@/server/api/handler";

/**
 * Lead inbox. Query: `search`, `providers` (comma-separated or repeated), `statuses`, `projectId`,
 * `monitorId`, `runId` (one monitor run), `minScore`, `maxScore`, `sort` (score, the default | newest | published), `page`, `pageSize`.
 */
export const GET = workspaceRoute("workspace:read", async ({ request, workspaceId, container }) =>
  paged(await container.leads.getLeadInbox(workspaceId, queryOf(request))),
);
