import { describe, expect, it } from "vitest";
import { createRedditProvider } from "./provider";

/**
 * Calls redditapis.com with REDDIT_API_KEY from the root .env. Opt in with LEADGREP_LIVE_TESTS=1.
 * Costs 2 search calls (about $0.003, or 2 reads of a plan); the key check is free.
 */
const apiKey = process.env.REDDIT_API_KEY?.trim() || undefined;

describe.skipIf(process.env.LEADGREP_LIVE_TESTS !== "1" || !apiKey)(
  "Reddit via redditapis.com (live)",
  () => {
    const provider = createRedditProvider();

    it("accepts the configured key and rejects a made-up one", async () => {
      expect(await provider.validateCredentials({ apiKey })).toEqual({ valid: true });
      expect(await provider.validateCredentials({ apiKey: "not-a-real-key" })).toMatchObject({
        valid: false,
      });
    }, 60_000);

    it("returns recent normalized posts", async () => {
      const since = new Date(Date.now() - 30 * 24 * 3_600_000);
      const result = await provider.searchPosts({
        keywords: ["looking for a crm"],
        since,
        limit: 20,
        credentials: { apiKey },
      });
      expect(result.posts.length).toBeGreaterThan(0);
      for (const post of result.posts) {
        expect(post.sourceUrl).toMatch(
          /^https:\/\/www\.reddit\.com\/(r\/\w+\/)?comments\/[a-z0-9]+\//,
        );
        expect(post.content.length).toBeGreaterThan(0);
        expect(post.publishedAt!.getTime()).toBeGreaterThanOrEqual(since.getTime());
        expect(post.metadata?.via).toBe("redditapis.com");
      }
    }, 120_000);
  },
);
