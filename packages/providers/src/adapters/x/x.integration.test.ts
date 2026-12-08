import { describe, expect, it } from "vitest";
import { createXProvider } from "./provider";
import type { XServiceId } from "./service";

/**
 * Calls the real services with the keys in the root .env (SOCIALCRAWL_API_TOKEN, TWITTER_API_KEY
 * for twitterapi.io, SOCIALDATA_API_KEY, TWEX_API_KEY). Opt in with LEADGREP_LIVE_TESTS=1; each service is skipped
 * without its key. Costs well under a cent per service (one key check, one or two search pages).
 */
const live = process.env.LEADGREP_LIVE_TESTS === "1";
const keys: Record<XServiceId, string | undefined> = {
  socialcrawl: process.env.SOCIALCRAWL_API_TOKEN?.trim().replace(/^"|"$/g, "") || undefined,
  twitterapi: process.env.TWITTER_API_KEY?.trim() || undefined,
  socialdata: process.env.SOCIALDATA_API_KEY?.trim() || undefined,
  twexapi: process.env.TWEX_API_KEY?.trim() || undefined,
};

for (const service of Object.keys(keys) as XServiceId[]) {
  const apiKey = keys[service];
  describe.skipIf(!live || !apiKey)(`X via ${service} (live)`, () => {
    const provider = createXProvider();
    const credentials = { apiKey, configuration: { service } };

    it("accepts the configured key and rejects a made-up one", async () => {
      expect(await provider.validateCredentials(credentials)).toEqual({ valid: true });
      expect(
        await provider.validateCredentials({
          apiKey: "not-a-real-key",
          configuration: { service },
        }),
      ).toMatchObject({ valid: false });
    }, 90_000);

    it("returns recent normalized posts", async () => {
      const since = new Date(Date.now() - 3 * 24 * 3_600_000);
      const result = await provider.searchPosts({
        keywords: ["need a crm", "crm recommendation"],
        since,
        limit: 20,
        credentials,
      });
      expect(result.posts.length).toBeGreaterThan(0);
      for (const post of result.posts) {
        expect(post.sourceUrl).toMatch(/^https:\/\/x\.com\/\w+\/status\/\d+$/);
        expect(post.content.length).toBeGreaterThan(0);
        expect(post.publishedAt!.getTime()).toBeGreaterThan(since.getTime() - 60_000);
        expect(post.metadata?.via).toBeTruthy();
      }
    }, 180_000);
  });
}
