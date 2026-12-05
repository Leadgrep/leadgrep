import { ok, userRoute } from "@/server/api/handler";

/** Deployment status the UI needs: whether AI scoring is configured. Never includes keys. */
export const GET = userRoute(async ({ container }) =>
  ok({
    ai: container.ai,
    mockProviderEnabled: container.providers.has("mock"),
  }),
);
