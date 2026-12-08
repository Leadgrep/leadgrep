import { describe, expect, it } from "vitest";
import { createRedditProvider } from "./provider";
import type { RedditServiceId } from "./service";

/**
 * Calls the real services with the keys in the root .env: SOCIALCRAWL_API_TOKEN (1 credit per page,
 * at most 2 pages) and REDDIT_API_KEY for redditapis.com (2 search calls, about $0.003). Opt in
 * with LEADGREP_LIVE_TESTS=1; each service is skipped without its key. Key checks are free.
 */
const live = process.env.LEADGREP_LIVE_TESTS === "1";
const keys: Record<RedditServiceId, string | undefined> = {
  socialcrawl: process.env.SOCIALCRAWL_API_TOKEN?.trim().replace(/^"|"$/g, "") || undefined,
  redditapis: process.env.REDDIT_API_KEY?.trim() || undefined,
};
const names: Record<RedditServiceId, string> = {
  socialcrawl: "SocialCrawl",
  redditapis: "redditapis.com",
};

for (const service of Object.keys(keys) as RedditServiceId[]) {
  const apiKey = keys[service];
  describe.skipIf(!live || !apiKey)(`Reddit via ${names[service]} (live)`, () => {
    const provider = createRedditProvider();
    const credentials = { apiKey, configuration: { service } };

    it("accepts the configured key and rejects a made-up one", async () => {
      expect(await provider.validateCredentials(credentials)).toEqual({ valid: true });
      expect(
        await provider.validateCredentials({
          apiKey: "not-a-real-key",
          configuration: { service },
        }),
      ).toMatchObject({ valid: false });
    }, 60_000);

    it("returns recent normalized posts", async () => {
      const since = new Date(Date.now() - 30 * 24 * 3_600_000);
      const result = await provider.searchPosts({
        keywords: ["looking for a crm"],
        since,
        limit: 20,
        credentials,
      });
      expect(result.posts.length).toBeGreaterThan(0);
      for (const post of result.posts) {
        expect(post.sourceUrl).toMatch(
          /^https:\/\/www\.reddit\.com\/(r\/\w+\/)?comments\/[a-z0-9]+\//,
        );
        expect(post.content.length).toBeGreaterThan(0);
        expect(post.publishedAt!.getTime()).toBeGreaterThanOrEqual(since.getTime());
        expect(post.metadata?.via).toBe(names[service]);
      }
    }, 120_000);
  });
}
