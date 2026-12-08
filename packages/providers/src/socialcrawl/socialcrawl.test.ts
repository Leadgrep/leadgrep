import { describe, expect, it, vi } from "vitest";
import {
  blueskySource,
  quoraQuestionToPost,
  quoraSource,
  quoraTimeFor,
  SOCIALCRAWL_SOURCES,
  stackOverflowQuestionToPost,
  stackOverflowSource,
  threadsSource,
} from "../adapters/socialcrawl-sources";
import { createRedditProvider } from "../adapters/reddit/provider";
import { mapSocialCrawlRedditPost } from "../adapters/reddit/socialcrawl";
import { createXProvider } from "../adapters/x/provider";
import { mapSocialCrawlTweet } from "../adapters/x/socialcrawl";
import { ProviderError } from "../errors/provider-errors";
import { createBuiltinProviderRegistry } from "../registry/builtin";
import { createServerProviderCredentials, serverXService } from "../registry/server-credentials";
import { createSocialCrawlAccount } from "./account";
import { createSocialCrawlSourceProvider, toPlainQuery } from "./source";
import { mapUnifiedPost, parseUnifiedPage } from "./unified";

const KEY = "socialcrawl-test-SECRET";
const NOW = new Date("2026-12-08T12:00:00Z");
const noSleep = vi.fn(async (_ms: number) => undefined);

/** A row in SocialCrawl's unified format, as observed on every platform. */
function row(post: Record<string, unknown>) {
  return {
    post: {
      content: { text: "Can anyone recommend a CRM for a small agency?", media_urls: null },
      author: { username: "jane", display_name: "Jane", avatar_url: null, verified: false },
      engagement: { views: null, likes: 3, comments: 2, shares: 0, saves: null },
      flags: { nsfw: null, deleted: false },
      published_at: "2026-12-07T10:00:00.000Z",
      ext: {},
      ...post,
    },
    computed: { language: "en" },
  };
}

function page(
  items: unknown[],
  pagination: Record<string, unknown> = { next_cursor: null, has_more: false },
) {
  return {
    success: true,
    platform: "test",
    data: { items, total: items.length },
    credits_used: 1,
    credits_remaining: 90,
    pagination,
  };
}

const threadsRow = (id: string, extra: Record<string, unknown> = {}) =>
  row({ id, url: `https://www.threads.com/@jane.doe/post/Dgq${id.slice(-6)}`, ...extra });
const blueskyRow = (id: string, publishedAt: string) =>
  row({
    id,
    url: `https://bsky.app/profile/jane.bsky.social/post/${id}`,
    author: { username: "jane.bsky.social", display_name: "Jane" },
    published_at: publishedAt,
  });

describe("SocialCrawl unified format", () => {
  it("maps rows and drops deleted, malformed or foreign ids", () => {
    const post = mapUnifiedPost(row({ id: "123456789" }), /^\d+$/)!;
    expect(post).toMatchObject({
      id: "123456789",
      text: "Can anyone recommend a CRM for a small agency?",
      authorHandle: "jane",
      authorName: "Jane",
      likes: 3,
      comments: 2,
      shares: 0,
    });
    expect(post.publishedAt?.toISOString()).toBe("2026-12-07T10:00:00.000Z");
    expect(mapUnifiedPost(row({ id: "1", flags: { deleted: true } }), /^\d+$/)).toBeNull();
    expect(mapUnifiedPost(row({ id: "abc" }), /^\d+$/)).toBeNull();
    // Numeric JSON ids lose precision: only strings are accepted.
    expect(mapUnifiedPost(row({ id: 123 }), /^\d+$/)).toBeNull();
    expect(mapUnifiedPost({ nope: true }, /^\d+$/)).toBeNull();
  });

  it("reads paging and rejects unsuccessful pages", () => {
    expect(parseUnifiedPage(page([], { next_cursor: "c", has_more: true }))).toMatchObject({
      nextCursor: "c",
      hasMore: true,
    });
    expect(parseUnifiedPage(page([], { next_cursor: "c", has_more: false }))).toMatchObject({
      nextCursor: undefined,
      hasMore: false,
    });
    expect(parseUnifiedPage({ success: false, error: { type: "X" } })).toBeNull();
  });

  it("builds plain queries without operators", () => {
    expect(toPlainQuery(' "best CRM" (-spam) ')).toBe("best CRM spam");
    expect(toPlainQuery('""')).toBe("");
  });
});

describe("SocialCrawl sources", () => {
  it("registers Threads, Bluesky, Quora and Stack Overflow with the SocialCrawl account", () => {
    const registry = createBuiltinProviderRegistry();
    expect(SOCIALCRAWL_SOURCES.map((source) => source.id)).toEqual([
      "threads",
      "bluesky",
      "quora",
      "stackoverflow",
    ]);
    for (const id of ["linkedin", "x", "reddit", "threads", "bluesky", "quora", "stackoverflow"]) {
      expect(registry.find(id)?.credentialAccount).toBe("socialcrawl");
    }
    expect(registry.find("hackernews")?.credentialAccount).toBeUndefined();
    expect(registry.listAccounts().map((account) => account.id)).toEqual(["socialcrawl"]);
  });

  it("searches Threads per keyword since the watermark, following cursors up to the cap", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      const cursor = url.searchParams.get("cursor");
      if (!cursor) {
        return Response.json(
          page([threadsRow("4047296840784677353"), threadsRow("4047296840784677354")], {
            next_cursor: "c1",
            has_more: true,
          }),
        );
      }
      return Response.json(
        page([threadsRow("4047296840784677355")], { next_cursor: "c2", has_more: true }),
      );
    });
    const provider = createSocialCrawlSourceProvider(threadsSource, {
      fetch: fetchMock,
      sleep: noSleep,
      now: () => NOW,
    });
    const result = await provider.searchPosts({
      keywords: ["recommend a CRM", "recommend a CRM", '"crm" (switch)'],
      since: new Date("2026-12-06T00:00:00Z"),
      credentials: { apiKey: KEY, configuration: { service: "socialcrawl" } },
    });
    // 2 keywords × 2 pages (the cap); the second keyword finds the same posts again.
    expect(fetchMock).toHaveBeenCalledTimes(4);
    const first = new URL(String(fetchMock.mock.calls[0]![0]));
    expect(first.pathname).toBe("/v1/threads/search");
    expect(first.searchParams.get("query")).toBe("recommend a CRM");
    expect(first.searchParams.get("start_date")).toBe("2026-12-06");
    expect(new URL(String(fetchMock.mock.calls[2]![0])).searchParams.get("query")).toBe(
      "crm switch",
    );
    expect(new Headers(fetchMock.mock.calls[0]![1]?.headers).get("x-api-key")).toBe(KEY);
    expect(result.posts.map((post) => post.externalId)).toEqual([
      "4047296840784677353",
      "4047296840784677354",
      "4047296840784677355",
    ]);
    expect(result.posts[0]).toMatchObject({
      provider: "threads",
      sourceUrl: "https://www.threads.com/@jane.doe/post/Dgq677353",
      authorHandle: "jane",
      authorProfileUrl: "https://www.threads.com/@jane",
      metadata: { type: "post", via: "SocialCrawl", likes: 3, numComments: 2 },
    });
  });

  it("drops posts older than since and stops paging there; skips posts without a valid link", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      Response.json(
        page(
          [
            threadsRow("4047296840784677353"),
            threadsRow("4047296840784677354", { published_at: "2026-11-01T00:00:00Z" }),
            threadsRow("4047296840784677356", { url: "https://evil.example/@x/post/abc" }),
          ],
          { next_cursor: "more", has_more: true },
        ),
      ),
    );
    const result = await createSocialCrawlSourceProvider(threadsSource, {
      fetch: fetchMock,
      sleep: noSleep,
      now: () => NOW,
    }).searchPosts({
      keywords: ["need a crm"],
      since: new Date("2026-12-01T00:00:00Z"),
      credentials: { apiKey: KEY },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.posts.map((post) => post.externalId)).toEqual(["4047296840784677353"]);
  });

  it("walks Bluesky back with until, and builds links from handle and id", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const until = new URL(String(input)).searchParams.get("until");
      return until
        ? Response.json(page([blueskyRow("3n3yxn2g5fc26", "2026-12-06T08:00:00.000Z")]))
        : Response.json(
            page(
              [
                blueskyRow("3n42ltlkwvq2f", "2026-12-07T09:25:09.000Z"),
                blueskyRow("3n42ltlkwvq2g", "2026-12-07T08:00:00.000Z"),
              ],
              { next_cursor: null, has_more: true },
            ),
          );
    });
    const result = await createSocialCrawlSourceProvider(blueskySource, {
      fetch: fetchMock,
      sleep: noSleep,
      now: () => NOW,
    }).searchPosts({ keywords: ["crm"], credentials: { apiKey: KEY } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const first = new URL(String(fetchMock.mock.calls[0]![0]));
    expect(first.searchParams.get("sort")).toBe("latest");
    // No watermark: the last 7 days.
    expect(first.searchParams.get("since")).toBe("2026-12-01T12:00:00.000Z");
    expect(new URL(String(fetchMock.mock.calls[1]![0])).searchParams.get("until")).toBe(
      "2026-12-07T08:00:00.000Z",
    );
    expect(result.posts.map((post) => post.sourceUrl)).toEqual([
      "https://bsky.app/profile/jane.bsky.social/post/3n42ltlkwvq2f",
      "https://bsky.app/profile/jane.bsky.social/post/3n42ltlkwvq2g",
      "https://bsky.app/profile/jane.bsky.social/post/3n3yxn2g5fc26",
    ]);
    expect(result.latestPublishedAt?.toISOString()).toBe("2026-12-07T09:25:09.000Z");
  });

  it("maps Quora questions and refuses Spaces on other subdomains", () => {
    const question = quoraQuestionToPost(
      mapUnifiedPost(
        row({
          id: "229745946",
          url: "https://www.quora.com/unanswered/What-CRM-works-best-for-small-businesses",
          content: { text: "What CRM works best for small businesses?" },
          author: { username: null, display_name: null },
        }),
        quoraSource.idPattern,
      )!,
    );
    expect(question).toMatchObject({
      provider: "quora",
      externalId: "229745946",
      title: "What CRM works best for small businesses?",
      sourceUrl: "https://www.quora.com/unanswered/What-CRM-works-best-for-small-businesses",
      metadata: { type: "question", unanswered: true, via: "SocialCrawl" },
    });
    expect(question?.authorName).toBeUndefined();
    const space = mapUnifiedPost(
      row({ id: "229984263", url: "https://spam-space.quora.com/Buy-Old-Gmail-Accounts" }),
      quoraSource.idPattern,
    )!;
    expect(quoraQuestionToPost(space)).toBeNull();
  });

  it("makes one Quora call per keyword with the narrowest time filter", async () => {
    const ago = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);
    expect(quoraTimeFor(ago(2), NOW)).toBe("day");
    expect(quoraTimeFor(ago(100), NOW)).toBe("week");
    expect(quoraTimeFor(ago(24 * 20), NOW)).toBe("month");
    expect(quoraTimeFor(ago(24 * 200), NOW)).toBe("year");
    expect(quoraTimeFor(ago(24 * 900), NOW)).toBe("all");

    const fetchMock = vi.fn<typeof fetch>(async () =>
      Response.json(page([], { next_cursor: "ignored", has_more: true })),
    );
    await createSocialCrawlSourceProvider(quoraSource, {
      fetch: fetchMock,
      sleep: noSleep,
      now: () => NOW,
    }).searchPosts({
      keywords: Array.from({ length: 7 }, (_, i) => `crm ${i}`),
      since: ago(5),
      mode: "backfill",
      credentials: { apiKey: KEY },
    });
    // At most 5 keywords (25 credits), never paged.
    expect(fetchMock).toHaveBeenCalledTimes(5);
    const url = new URL(String(fetchMock.mock.calls[0]![0]));
    expect(url.pathname).toBe("/v1/quora/search");
    expect(url.searchParams.get("time")).toBe("day");
    expect(url.searchParams.get("limit")).toBe("10");
  });

  it("maps Stack Overflow questions with their excerpt, score and tags", async () => {
    const raw = row({
      id: "80016521",
      url: "https://stackoverflow.com/questions/80016521/how-to-delete-unused-columns-in-dynamics-crm",
      content: { text: "How to delete unused columns in Dynamics CRM &amp; Power Apps?" },
      author: { username: "Edward", display_name: "Edward" },
      engagement: { views: 104, likes: -4, comments: 0, shares: null },
      ext: {
        description: "There are unused columns I want to delete.",
        tags: ["dynamics-crm", "powerapps", 7],
        stackoverflow: { is_answered: false },
      },
    });
    const post = stackOverflowQuestionToPost(mapUnifiedPost(raw, stackOverflowSource.idPattern)!);
    expect(post).toMatchObject({
      provider: "stackoverflow",
      title: "How to delete unused columns in Dynamics CRM & Power Apps?",
      content:
        "How to delete unused columns in Dynamics CRM & Power Apps?\n\nThere are unused columns I want to delete.",
      metadata: {
        type: "question",
        score: -4,
        views: 104,
        tags: ["dynamics-crm", "powerapps"],
        answered: false,
      },
    });
    expect(post?.metadata).not.toHaveProperty("likes");

    const fetchMock = vi.fn<typeof fetch>(async () => Response.json(page([raw])));
    await createSocialCrawlSourceProvider(stackOverflowSource, {
      fetch: fetchMock,
      sleep: noSleep,
      now: () => NOW,
    }).searchPosts({ keywords: ["crm"], credentials: { apiKey: KEY } });
    const url = new URL(String(fetchMock.mock.calls[0]![0]));
    expect(url.searchParams.get("sort")).toBe("creation");
    expect(url.searchParams.get("limit")).toBe("30");
  });

  it("retries 429 and 5xx, explains 401 and 402, and never retries an unexpected response", async () => {
    const sleep = vi.fn(async (_ms: number) => undefined);
    const responses = [
      Response.json({ success: false }, { status: 429, headers: { "retry-after": "3" } }),
      Response.json({ success: false, error: { type: "UPSTREAM_ERROR" } }, { status: 504 }),
      Response.json(page([threadsRow("4047296840784677353")])),
    ];
    const result = await createSocialCrawlSourceProvider(threadsSource, {
      fetch: vi.fn<typeof fetch>(async () => responses.shift()!),
      sleep,
      now: () => NOW,
    }).searchPosts({ keywords: ["need a crm"], credentials: { apiKey: KEY } });
    expect(result.posts).toHaveLength(1);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([3_000, 2_000]);

    for (const [status, kind, message] of [
      [401, "authentication", /rejected the API key/],
      [402, "invalid_request", /balance is too low/],
    ] as const) {
      const fetchMock = vi.fn<typeof fetch>(
        async () => new Response('{"success":false}', { status }),
      );
      const error = await createSocialCrawlSourceProvider(quoraSource, {
        fetch: fetchMock,
        sleep: noSleep,
      })
        .searchPosts({ keywords: ["crm"], credentials: { apiKey: KEY } })
        .catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(ProviderError);
      expect(error).toMatchObject({ kind, retryable: false });
      expect((error as Error).message).toMatch(message);
      expect((error as Error).message).not.toContain(KEY);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    }

    const unexpected = vi.fn<typeof fetch>(async () => Response.json({ data: [] }));
    await expect(
      createSocialCrawlSourceProvider(blueskySource, {
        fetch: unexpected,
        sleep: noSleep,
      }).searchPosts({ keywords: ["crm"], credentials: { apiKey: KEY } }),
    ).rejects.toMatchObject({ kind: "unavailable", retryable: false });
    expect(unexpected).toHaveBeenCalledTimes(1);
  });

  it("needs a key and a keyword", async () => {
    const provider = createSocialCrawlSourceProvider(threadsSource, { sleep: noSleep });
    await expect(provider.searchPosts({ keywords: ["crm"] })).rejects.toMatchObject({
      kind: "not_configured",
    });
    await expect(
      provider.searchPosts({ keywords: ['""', " "], credentials: { apiKey: KEY } }),
    ).rejects.toMatchObject({ kind: "invalid_request" });
  });
});

describe("X and Reddit through SocialCrawl", () => {
  it("maps tweets and sends since_time as SocialCrawl's since", async () => {
    const raw = row({
      id: "2129986680430235884",
      url: "https://x.com/jane/status/2129986680430235884",
      engagement: { views: 40, likes: 1, comments: 2, shares: 3 },
      ext: {
        author_followers: 205,
        in_reply_to_id: "2129986680430235000",
        in_reply_to_username: "bob",
        conversation_id: "2129986680430235000",
        content_language: "en",
        quoted_post: null,
      },
    });
    expect(mapSocialCrawlTweet(raw)).toMatchObject({
      id: "2129986680430235884",
      likes: 1,
      replies: 2,
      reposts: 3,
      views: 40,
      isReply: true,
      isQuote: false,
      isRetweet: false,
      inReplyToUsername: "bob",
      lang: "en",
      author: { userName: "jane", name: "Jane", followers: 205 },
    });

    const fetchMock = vi.fn<typeof fetch>(async () => Response.json(page([raw])));
    const result = await createXProvider({ fetch: fetchMock, sleep: noSleep }).searchPosts({
      keywords: ["recommend a crm"],
      since: new Date("2026-12-07T00:00:00Z"),
      credentials: { apiKey: KEY, configuration: { service: "socialcrawl" } },
    });
    const url = new URL(String(fetchMock.mock.calls[0]![0]));
    expect(url.pathname).toBe("/v1/twitter/search/tweets");
    expect(url.searchParams.get("query")).toBe('"recommend a crm"');
    expect(url.searchParams.get("since")).toBe("2026-12-07T00:00:00.000Z");
    expect(url.searchParams.get("sort")).toBe("latest");
    expect(result.posts[0]).toMatchObject({
      sourceUrl: "https://x.com/jane/status/2129986680430235884",
      metadata: { type: "reply", via: "SocialCrawl" },
    });
  });

  it("maps Reddit posts with title, body, subreddit and permalink", async () => {
    const raw = row({
      id: "1yflo6v",
      url: "https://www.reddit.com/r/smallbusiness/comments/1yflo6v/which_crm_should_i_use/",
      content: { text: "Which CRM should I use? We are a 3-person agency." },
      author: { username: "agencyowner", display_name: "t2_abc" },
      engagement: { likes: 14, comments: 9 },
      ext: {
        subreddit: "smallbusiness",
        title: "Which CRM should I use?",
        selftext: "We are a 3-person agency.",
        upvote_ratio: 0.93,
        flair: "Question",
        post_type: "text",
      },
    });
    expect(mapSocialCrawlRedditPost(raw)).toMatchObject({
      id: "1yflo6v",
      title: "Which CRM should I use?",
      text: "We are a 3-person agency.",
      subreddit: "smallbusiness",
      permalink: "/r/smallbusiness/comments/1yflo6v/which_crm_should_i_use/",
      score: 14,
      comments: 9,
      upvoteRatio: 0.93,
      isSelf: true,
    });

    const fetchMock = vi.fn<typeof fetch>(async (input) =>
      new URL(String(input)).searchParams.has("cursor")
        ? Response.json(page([]))
        : Response.json(page([raw], { next_cursor: "next", has_more: true })),
    );
    const result = await createRedditProvider({
      fetch: fetchMock,
      sleep: noSleep,
      now: () => NOW,
    }).searchPosts({
      keywords: ["which crm"],
      since: new Date("2026-12-02T00:00:00Z"),
      credentials: { apiKey: KEY, configuration: { service: "socialcrawl" } },
    });
    const url = new URL(String(fetchMock.mock.calls[0]![0]));
    expect(url.pathname).toBe("/v1/reddit/search");
    expect(url.searchParams.get("timeframe")).toBe("week");
    expect(url.searchParams.get("sort")).toBe("new");
    expect(new URL(String(fetchMock.mock.calls[1]![0])).searchParams.get("cursor")).toBe("next");
    expect(result.posts[0]).toMatchObject({
      sourceUrl: "https://www.reddit.com/r/smallbusiness/comments/1yflo6v/which_crm_should_i_use/",
      title: "Which CRM should I use?",
      content: "We are a 3-person agency.",
      metadata: { subreddit: "smallbusiness", via: "SocialCrawl" },
    });
  });

  it("keeps keys saved before the service choice on their original services", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => Response.json({ tweets: [] }));
    await createXProvider({ fetch: fetchMock, sleep: noSleep }).searchPosts({
      keywords: ["crm"],
      credentials: { apiKey: KEY },
    });
    expect(String(fetchMock.mock.calls[0]![0])).toMatch(/^https:\/\/api\.twitterapi\.io\//);
    const redditFetch = vi.fn<typeof fetch>(async () => Response.json({ posts: [] }));
    await createRedditProvider({ fetch: redditFetch, sleep: noSleep }).searchPosts({
      keywords: ["crm"],
      credentials: { apiKey: KEY },
    });
    expect(String(redditFetch.mock.calls[0]![0])).toMatch(/^https:\/\/api\.redditapis\.com\//);
  });
});

describe("one SocialCrawl key", () => {
  it("validates the account key with the free balance call", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      Response.json({ success: true, data: { balance: 90 } }),
    );
    const account = createSocialCrawlAccount({ fetch: fetchMock });
    expect(await account.validateCredentials({ apiKey: KEY })).toEqual({ valid: true });
    expect(String(fetchMock.mock.calls[0]![0])).toBe(
      "https://www.socialcrawl.dev/v1/credits/balance",
    );
    const rejecting = createSocialCrawlAccount({
      fetch: vi.fn<typeof fetch>(async () => new Response("{}", { status: 401 })),
    });
    expect(await rejecting.validateCredentials({ apiKey: "bad" })).toMatchObject({
      valid: false,
    });
    expect(await account.validateCredentials({ apiKey: " " })).toMatchObject({ valid: false });
  });

  it("offers SOCIALCRAWL_API_TOKEN to every SocialCrawl source, X and Reddit by default", () => {
    const socialCrawl = { apiKey: "sc", configuration: { service: "socialcrawl" } };
    const lookup = createServerProviderCredentials({ SOCIALCRAWL_API_TOKEN: " sc " });
    for (const id of [
      "socialcrawl",
      "linkedin",
      "x",
      "reddit",
      "threads",
      "bluesky",
      "quora",
      "stackoverflow",
    ]) {
      expect(lookup(id)).toEqual(socialCrawl);
    }
    expect(lookup("hackernews")).toBeUndefined();

    const mixed = createServerProviderCredentials({
      SOCIALCRAWL_API_TOKEN: "sc",
      TWITTER_API_KEY: "tw",
      REDDIT_API_KEY: "rd",
    });
    // Standalone keys stay available but SocialCrawl is the default…
    expect(mixed("x")).toEqual(socialCrawl);
    expect(mixed("reddit")).toEqual(socialCrawl);
    expect(mixed("threads")).toEqual(socialCrawl);
    // …unless a *_PROVIDER variable picks them, or there is no SocialCrawl key.
    const picked = createServerProviderCredentials({
      SOCIALCRAWL_API_TOKEN: "sc",
      TWITTER_API_PROVIDER: "twexapi",
      TWEX_API_KEY: "tx",
      REDDIT_API_PROVIDER: "redditapis",
      REDDIT_API_KEY: "rd",
    });
    expect(picked("x")).toEqual({ apiKey: "tx", configuration: { service: "twexapi" } });
    expect(picked("reddit")).toEqual({ apiKey: "rd", configuration: { service: "redditapis" } });
    const standalone = createServerProviderCredentials({
      TWEX_API_KEY: "tx",
      REDDIT_API_KEY: "rd",
    });
    expect(standalone("x")).toEqual({ apiKey: "tx", configuration: { service: "twexapi" } });
    expect(standalone("reddit")).toEqual({
      apiKey: "rd",
      configuration: { service: "redditapis" },
    });
    expect(standalone("threads")).toBeUndefined();
    // A picked service without its key gives no server key (never another service's key).
    expect(
      createServerProviderCredentials({
        SOCIALCRAWL_API_TOKEN: "sc",
        REDDIT_API_PROVIDER: "redditapis",
      })("reddit"),
    ).toBeUndefined();
    expect(
      serverXService({
        SOCIALCRAWL_API_TOKEN: "sc",
        TWITTER_API_KEY: "tw",
        TWITTER_API_PROVIDER: "socialcrawl",
      }),
    ).toEqual({ service: "socialcrawl", apiKey: "sc" });
    expect(createServerProviderCredentials({})("threads")).toBeUndefined();
  });
});
