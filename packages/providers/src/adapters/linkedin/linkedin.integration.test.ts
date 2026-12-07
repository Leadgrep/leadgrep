import { describe, expect, it } from "vitest";
import { createLinkedInProvider } from "./provider";

/**
 * Calls SocialCrawl with SOCIALCRAWL_API_TOKEN from the root .env. Opt in with
 * LEADGREP_LIVE_TESTS=1. Costs at most 2 pages (10 credits; free when repeated within
 * SocialCrawl's 2-minute cache); the key check is free.
 */
const apiKey = process.env.SOCIALCRAWL_API_TOKEN?.trim().replace(/^"|"$/g, "") || undefined;

describe.skipIf(process.env.LEADGREP_LIVE_TESTS !== "1" || !apiKey)(
  "LinkedIn via SocialCrawl (live)",
  () => {
    const provider = createLinkedInProvider();

    it("accepts the configured key and rejects a made-up one", async () => {
      expect(await provider.validateCredentials({ apiKey })).toEqual({ valid: true });
      expect(await provider.validateCredentials({ apiKey: "not-a-real-key" })).toMatchObject({
        valid: false,
      });
    }, 60_000);

    it("returns recent normalized posts", async () => {
      const since = new Date(Date.now() - 24 * 3_600_000);
      const result = await provider.searchPosts({
        keywords: ["need a crm"],
        since,
        limit: 20,
        credentials: { apiKey },
      });
      expect(result.posts.length).toBeGreaterThan(0);
      for (const post of result.posts) {
        expect(post.sourceUrl).toMatch(/^https:\/\/(www\.)?linkedin\.com\//);
        expect(post.externalId).toMatch(/^\d+$/);
        expect(post.content.length).toBeGreaterThan(0);
        expect(post.publishedAt!.getTime()).toBeGreaterThanOrEqual(since.getTime());
        expect(post.metadata?.via).toBe("SocialCrawl");
      }
    }, 120_000);
  },
);
