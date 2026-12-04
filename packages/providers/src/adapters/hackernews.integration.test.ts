import { describe, expect, it } from "vitest";
import { createHackerNewsProvider } from "./hackernews";

/** Calls the real HN Search API. Opt in with LEADGREP_LIVE_TESTS=1 (network required). */
describe.skipIf(process.env.LEADGREP_LIVE_TESTS !== "1")("Hacker News adapter (live)", () => {
  it("returns recent normalized posts", async () => {
    const since = new Date(Date.now() - 30 * 24 * 3_600_000);
    const result = await createHackerNewsProvider().searchPosts({
      keywords: ["open source"],
      since,
      limit: 10,
    });
    expect(result.posts.length).toBeGreaterThan(0);
    for (const post of result.posts) {
      expect(post.sourceUrl).toMatch(/^https:\/\/news\.ycombinator\.com\/item\?id=\d+$/);
      expect(post.content.length).toBeGreaterThan(0);
      expect(post.content).not.toMatch(/<[a-z]+[^>]*>/i);
      expect(post.publishedAt!.getTime()).toBeGreaterThan(since.getTime());
    }
  });
});
