import { AI_PROVIDER_IDS, type AIProviderId, type NormalizedPost } from "@leadgrep/types";
import { describe, expect, it } from "vitest";
import { createIntentScorerFromEnv } from "./config";

/**
 * Calls the real AI provider configured in the root .env. Opt in with LEADGREP_LIVE_TESTS=1
 * (costs a few cents at most). Skipped when no key is set for AI_PROVIDER.
 */
const provider = (process.env.AI_PROVIDER ?? "gemini") as AIProviderId;
const env = {
  AI_PROVIDER: AI_PROVIDER_IDS.includes(provider) ? provider : "gemini",
  AI_MODEL: process.env.AI_MODEL || undefined,
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || undefined,
  OPENAI_API_KEY: process.env.OPENAI_API_KEY || undefined,
} as const;
const scorer = createIntentScorerFromEnv(env);

describe.skipIf(process.env.LEADGREP_LIVE_TESTS !== "1" || !scorer)(
  `intent scoring (live, ${env.AI_PROVIDER})`,
  () => {
    it("scores clear buying intent above an unrelated post", async () => {
      const posts: NormalizedPost[] = [
        {
          provider: "test",
          externalId: "buyer",
          sourceUrl: "https://example.com/1",
          title: "Looking for a simple CRM, budget ready",
          content:
            "We're a 6-person B2B startup and Salesforce is way too complex for us. Looking for a simple CRM we can set up this week. Happy to pay. Recommendations?",
        },
        {
          provider: "test",
          externalId: "unrelated",
          sourceUrl: "https://example.com/2",
          content: "Just finished a 10k run, new personal best!",
        },
      ];
      const result = await scorer!.scorePosts(
        {
          name: "Pipeline CRM",
          website: null,
          productDescription: "A simple CRM for small B2B teams",
          targetAudience: "Small B2B startups",
          idealCustomerProfile: null,
          painPoints: ["Salesforce is too complex"],
          competitors: ["Salesforce"],
          keywords: ["crm"],
        },
        posts,
      );
      const byId = new Map(result.assessments.map((a) => [a.externalId, a]));
      expect(byId.get("buyer")!.intentScore).toBeGreaterThanOrEqual(7);
      expect(byId.get("unrelated")!.intentScore).toBeLessThanOrEqual(2);
      expect(result.usage?.totalTokens).toBeGreaterThan(0);
    }, 120_000);
  },
);
