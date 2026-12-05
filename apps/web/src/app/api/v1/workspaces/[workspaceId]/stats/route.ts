import { ApiError } from "@/server/api/errors";
import { ok, workspaceRoute } from "@/server/api/handler";

function validTimeZone(value: string | null): string | undefined {
  if (!value) return undefined;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return value;
  } catch {
    throw new ApiError(400, "invalid_request", "Unknown time zone", {
      fields: { timezone: ["Unknown time zone"] },
    });
  }
}

/** Dashboard metrics. `?timezone=Europe/Berlin` sets where "today" starts (default UTC). */
export const GET = workspaceRoute("workspace:read", async ({ request, workspaceId, container }) => {
  const timezone = validTimeZone(new URL(request.url).searchParams.get("timezone"));
  return ok(await container.statistics.getDiscoveryStatistics(workspaceId, { timezone }));
});
