import { describe, expect, it } from "vitest";
import { createXProvider } from "./x-twitterapi";

const apiKey = process.env.TWITTER_API_KEY?.trim();

/**
 * Calls the real twitterapi.io API with TWITTER_API_KEY from the root .env. Opt in with
 * LEADGREP_LIVE_TESTS=1; costs a fraction of a cent (one key check, one or two search pages).
 */
describe.skipIf(process.env.LEADGREP_LIVE_TESTS !== "1" || !apiKey)("X adapter (live)", () => {
  const provider = createXProvider();

  it("accepts the configured key and rejects a made-up one", async () => {
    expect(await provider.validateCredentials({ apiKey })).toEqual({ valid: true });
    expect(await provider.validateCredentials({ apiKey: "not-a-real-key" })).toMatchObject({
      valid: false,
    });
  }, 60_000);

  it("returns recent normalized posts", async () => {
    const since = new Date(Date.now() - 3 * 24 * 3_600_000);
    const result = await provider.searchPosts({
      keywords: ["need a crm", "crm recommendation"],
      since,
      limit: 20,
      credentials: { apiKey },
    });
    expect(result.posts.length).toBeGreaterThan(0);
    for (const post of result.posts) {
      expect(post.sourceUrl).toMatch(/^https:\/\/x\.com\/\w+\/status\/\d+$/);
      expect(post.content.length).toBeGreaterThan(0);
      expect(post.publishedAt!.getTime()).toBeGreaterThan(since.getTime() - 60_000);
    }
  }, 180_000);
});
