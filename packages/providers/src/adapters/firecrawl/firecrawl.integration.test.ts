import { describe, expect, it } from "vitest";
import { createServiceHttp } from "../../http/service-http";
import { explainFirecrawlStatus, scrapePage } from "./api";
import { createFirecrawlProvider } from "./provider";

/**
 * Calls Firecrawl with FIRECRAWL_API_KEY from the root .env. Opt in with LEADGREP_LIVE_TESTS=1.
 * Costs about 3 credits: one search of up to 10 results (2) and one to three pages; the key check is
 * free.
 */
const apiKey = process.env.FIRECRAWL_API_KEY?.trim().replace(/^"|"$/g, "") || undefined;

describe.skipIf(process.env.LEADGREP_LIVE_TESTS !== "1" || !apiKey)(
  "Open web via Firecrawl (live)",
  () => {
    const provider = createFirecrawlProvider();

    it("accepts the configured key and rejects a made-up one", async () => {
      expect(await provider.validateCredentials({ apiKey })).toEqual({ valid: true });
      expect(await provider.validateCredentials({ apiKey: "fc-not-a-real-key" })).toMatchObject({
        valid: false,
      });
    }, 60_000);

    it("finds web pages and reads one", async () => {
      const result = await provider.searchPosts({
        keywords: ["crm recommendations"],
        since: new Date(Date.now() - 7 * 24 * 3_600_000),
        credentials: { apiKey, configuration: { content: "snippets" } },
      });
      expect(result.posts.length).toBeGreaterThan(0);
      for (const post of result.posts) {
        expect(post.sourceUrl).toMatch(/^https?:\/\//);
        expect(post.sourceUrl).not.toMatch(/google\.com|reddit\.com|linkedin\.com/);
        expect(post.externalId).toMatch(/^[0-9a-f]{32}$/);
        expect(post.metadata).toMatchObject({ via: "Firecrawl", content: "snippet" });
      }

      const http = createServiceHttp({
        providerId: "firecrawl",
        headers: { authorization: `Bearer ${apiKey}` },
        retryDelayMs: 3_000,
        explainStatus: explainFirecrawlStatus,
        timeoutMs: 60_000,
      });
      // Some sites refuse to be read (403): try up to 3 results.
      let page;
      for (const post of result.posts.slice(0, 3)) {
        page = await scrapePage(http, post.sourceUrl).catch(() => undefined);
        if (page) break;
      }
      expect(page?.markdown.length).toBeGreaterThan(100);
      expect(Number(page?.metadata.statusCode)).toBeLessThan(400);
    }, 180_000);
  },
);
