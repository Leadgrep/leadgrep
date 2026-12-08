import { describe, expect, it } from "vitest";
import { createSocialCrawlAccount } from "../../socialcrawl/account";
import { createSocialCrawlSourceProvider } from "../../socialcrawl/source";
import { blueskySource } from "./bluesky";
import { quoraSource } from "./quora";
import { stackOverflowSource } from "./stackoverflow";
import { threadsSource } from "./threads";

/**
 * Calls SocialCrawl with SOCIALCRAWL_API_TOKEN from the root .env. Opt in with
 * LEADGREP_LIVE_TESTS=1. Costs about 9 credits (Threads 1–2, Bluesky 1–2, Quora 5, Stack Overflow 1;
 * free when repeated within SocialCrawl's 2-minute cache); the key checks are free.
 */
const apiKey = process.env.SOCIALCRAWL_API_TOKEN?.trim().replace(/^"|"$/g, "") || undefined;
const DAY = 24 * 3_600_000;

describe.skipIf(process.env.LEADGREP_LIVE_TESTS !== "1" || !apiKey)(
  "SocialCrawl sources (live)",
  () => {
    it("accepts the configured key and rejects a made-up one", async () => {
      const account = createSocialCrawlAccount();
      expect(await account.validateCredentials({ apiKey })).toEqual({ valid: true });
      expect(await account.validateCredentials({ apiKey: "not-a-real-key" })).toMatchObject({
        valid: false,
      });
    }, 60_000);

    const cases = [
      {
        source: threadsSource,
        keyword: "crm recommendations",
        days: 7,
        url: /^https:\/\/www\.threads\.(com|net)\/@/,
      },
      {
        source: blueskySource,
        keyword: "crm",
        days: 7,
        url: /^https:\/\/bsky\.app\/profile\/[^/]+\/post\/[a-z0-9]+$/,
      },
      {
        source: quoraSource,
        keyword: "best crm for small business",
        days: 30,
        url: /^https:\/\/(www\.)?quora\.com\//,
      },
      {
        source: stackOverflowSource,
        keyword: "crm",
        days: 60,
        url: /^https:\/\/stackoverflow\.com\/questions\/\d+/,
      },
    ];
    for (const { source, keyword, days, url } of cases) {
      it(`returns recent ${source.displayName} posts`, async () => {
        const since = new Date(Date.now() - days * DAY);
        const result = await createSocialCrawlSourceProvider(source).searchPosts({
          keywords: [keyword],
          since,
          limit: 20,
          credentials: { apiKey },
        });
        expect(result.posts.length).toBeGreaterThan(0);
        for (const post of result.posts) {
          expect(post.provider).toBe(source.id);
          expect(post.sourceUrl).toMatch(url);
          expect(post.content.length).toBeGreaterThan(0);
          expect(post.publishedAt!.getTime()).toBeGreaterThanOrEqual(since.getTime());
          expect(post.metadata?.via).toBe("SocialCrawl");
        }
      }, 180_000);
    }
  },
);
