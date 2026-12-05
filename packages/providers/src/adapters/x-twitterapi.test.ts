import { describe, expect, it, vi } from "vitest";
import { ProviderError } from "../errors/provider-errors";
import { createServerProviderCredentials } from "../registry/server-credentials";
import {
  buildXQueries,
  createXProvider,
  normalizeTweet,
  parseXDate,
  toXTerm,
} from "./x-twitterapi";

const KEY = "twitterapi-test-SECRET";

/** A tweet shaped like twitterapi.io's advanced search results (synthetic data). */
function tweet(id: string, overrides: Record<string, unknown> = {}) {
  return {
    type: "tweet",
    id,
    url: `https://x.com/founder_${id}/status/${id}`,
    text: `Looking for a simple CRM &amp; pipeline tool (${id})`,
    createdAt: "Sat Dec 05 15:24:15 +0000 2026",
    lang: "en",
    likeCount: 3,
    retweetCount: 1,
    replyCount: 2,
    viewCount: 120,
    isReply: false,
    isRetweet: false,
    isQuote: false,
    inReplyToId: null,
    inReplyToUsername: null,
    conversationId: id,
    author: { id: `u${id}`, userName: `founder_${id}`, name: `Founder ${id}`, followers: 170 },
    entities: { hashtags: [], urls: [], user_mentions: [] },
    quoted_tweet: null,
    retweeted_tweet: null,
    ...overrides,
  };
}

function page(tweets: unknown[], nextCursor = "") {
  return Response.json({ tweets, has_next_page: Boolean(nextCursor), next_cursor: nextCursor });
}

const noSleep = vi.fn(async () => undefined);

describe("X query building", () => {
  it("quotes phrases, strips query syntax from keywords and adds exclusions and since_time", () => {
    expect(toXTerm("crm alternative")).toBe('"crm alternative"');
    expect(toXTerm('  (from:elonmusk) "crm" -spam ')).toBe('"elonmusk crm spam"');
    expect(toXTerm("OR")).toBe('"OR"');
    const since = new Date("2026-12-01T00:00:00Z");
    expect(
      buildXQueries(["simple crm", "crm", "crm"], { excludedKeywords: ["job"], since }),
    ).toEqual(['("simple crm" OR crm) -job since_time:1796083200']);
  });

  it("splits long keyword lists to stay within 512 characters", () => {
    const keywords = Array.from({ length: 10 }, (_, i) => `keyword number ${i} ${"x".repeat(60)}`);
    const queries = buildXQueries(keywords, { since: new Date() });
    expect(queries.length).toBeGreaterThan(1);
    for (const query of queries) expect(query.length).toBeLessThanOrEqual(512);
    expect(queries.join(" ").match(/keyword number/g)).toHaveLength(10);
  });
});

describe("tweet normalization", () => {
  it("parses X's classic date format with its offset", () => {
    expect(parseXDate("Sat Dec 05 15:24:15 +0000 2026")?.toISOString()).toBe(
      "2026-12-05T15:24:15.000Z",
    );
    expect(parseXDate("Sat Dec 05 15:24:15 +0530 2026")?.toISOString()).toBe(
      "2026-12-05T09:54:15.000Z",
    );
    expect(parseXDate("2026-12-05T15:24:15.000Z")?.toISOString()).toBe("2026-12-05T15:24:15.000Z");
    expect(parseXDate("not a date")).toBeUndefined();
  });

  it("maps a tweet to a post with decoded text, expanded links and safe URLs", () => {
    const post = normalizeTweet(
      tweet("101", {
        text: "Need a CRM &lt;3 see https://t.co/abc",
        entities: { urls: [{ url: "https://t.co/abc", expanded_url: "https://example.com/crm" }] },
        isReply: true,
        inReplyToUsername: "someone",
        quoted_tweet: { text: "Which CRM do you use?" },
      }) as never,
    );
    expect(post).toEqual({
      provider: "x",
      externalId: "101",
      sourceUrl: "https://x.com/founder_101/status/101",
      content: "Need a CRM <3 see https://example.com/crm",
      authorName: "Founder 101",
      authorHandle: "founder_101",
      authorProfileUrl: "https://x.com/founder_101",
      publishedAt: new Date("2026-12-05T15:24:15.000Z"),
      metadata: {
        type: "reply",
        likes: 3,
        reposts: 1,
        replies: 2,
        views: 120,
        lang: "en",
        conversationId: "101",
        inReplyTo: "someone",
        authorFollowers: 170,
        quotedText: "Which CRM do you use?",
      },
    });
  });

  it("skips retweets and empty tweets, and never builds links from odd handles", () => {
    expect(normalizeTweet(tweet("1", { isRetweet: true }) as never)).toBeNull();
    expect(normalizeTweet(tweet("2", { retweeted_tweet: { id: "9" } }) as never)).toBeNull();
    expect(normalizeTweet(tweet("3", { text: "   " }) as never)).toBeNull();
    const odd = normalizeTweet(
      tweet("4", { author: { userName: "evil/../x", name: "Evil" } }) as never,
    );
    expect(odd?.sourceUrl).toBe("https://x.com/i/status/4");
    expect(odd?.authorProfileUrl).toBeUndefined();
  });
});

describe("X provider (twitterapi.io)", () => {
  it("searches with the key in a header, pages, de-duplicates and sorts newest first", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      if (url.searchParams.get("cursor") === "") {
        return page(
          [
            tweet("1", { createdAt: "Fri Dec 04 10:00:00 +0000 2026" }),
            tweet("2", { isRetweet: true }),
            { id: "not-a-number" },
          ],
          "next-page",
        );
      }
      return page([tweet("1"), tweet("3", { createdAt: "Sat Dec 05 10:00:00 +0000 2026" })]);
    });
    const provider = createXProvider({ fetch: fetchMock, sleep: noSleep });
    const result = await provider.searchPosts({
      keywords: ["simple crm"],
      since: new Date("2026-12-01T00:00:00Z"),
      credentials: { apiKey: KEY },
    });

    expect(result.posts.map((post) => post.externalId)).toEqual(["3", "1"]);
    expect(result.latestPublishedAt?.toISOString()).toBe("2026-12-05T10:00:00.000Z");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[0]!;
    const first = new URL(String(url));
    expect(`${first.origin}${first.pathname}`).toBe(
      "https://api.twitterapi.io/twitter/tweet/advanced_search",
    );
    expect(first.searchParams.get("query")).toBe('"simple crm" since_time:1796083200');
    expect(first.searchParams.get("queryType")).toBe("Latest");
    expect(new Headers(init!.headers).get("x-api-key")).toBe(KEY);
    expect(String(url)).not.toContain(KEY);
    expect(new URL(String(fetchMock.mock.calls[1]![0])).searchParams.get("cursor")).toBe(
      "next-page",
    );
  });

  it("stops paging at the page cap", async () => {
    let n = 0;
    const fetchMock = vi.fn<typeof fetch>(async () => page([tweet(String(++n))], "more"));
    const result = await createXProvider({ fetch: fetchMock, sleep: noSleep }).searchPosts({
      keywords: ["crm"],
      credentials: { apiKey: KEY },
    });
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(result.posts).toHaveLength(5);
  });

  it("retries 503 and 429 a few times, spaced for the free tier", async () => {
    const sleep = vi.fn(async (_ms: number) => undefined);
    const responses = [
      Response.json({ detail: "retry in a few seconds" }, { status: 503 }),
      Response.json({ error: "Too Many Requests" }, { status: 429 }),
      page([tweet("7")]),
    ];
    const fetchMock = vi.fn<typeof fetch>(async () => responses.shift()!);
    const result = await createXProvider({ fetch: fetchMock, sleep }).searchPosts({
      keywords: ["crm"],
      credentials: { apiKey: KEY },
    });
    expect(result.posts).toHaveLength(1);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep.mock.calls[0]![0]).toBeGreaterThanOrEqual(5_000);

    const alwaysDown = vi.fn<typeof fetch>(async () => new Response(null, { status: 503 }));
    const error = await createXProvider({ fetch: alwaysDown, sleep })
      .searchPosts({ keywords: ["crm"], credentials: { apiKey: KEY } })
      .catch((caught: unknown) => caught);
    expect(error).toMatchObject({ kind: "unavailable", retryable: true });
    expect(alwaysDown).toHaveBeenCalledTimes(4);
  });

  it("explains a rejected key, missing credits and a bad query without retrying", async () => {
    const statuses = [
      [401, "authentication", /rejected the API key/],
      [402, "invalid_request", /out of credits/],
      [400, "invalid_request", /search query/],
    ] as const;
    for (const [status, kind, message] of statuses) {
      const fetchMock = vi.fn<typeof fetch>(async () => new Response("{}", { status }));
      const error = await createXProvider({ fetch: fetchMock, sleep: noSleep })
        .searchPosts({ keywords: ["crm"], credentials: { apiKey: KEY } })
        .catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(ProviderError);
      expect(error).toMatchObject({ kind, retryable: false });
      expect((error as Error).message).toMatch(message);
      expect((error as Error).message).not.toContain(KEY);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    }
  });

  it("needs a key and a keyword", async () => {
    const provider = createXProvider({ fetch: vi.fn(), sleep: noSleep });
    await expect(provider.searchPosts({ keywords: ["crm"] })).rejects.toMatchObject({
      kind: "not_configured",
    });
    await expect(
      provider.searchPosts({ keywords: ["  ", '""'], credentials: { apiKey: KEY } }),
    ).rejects.toMatchObject({ kind: "invalid_request" });
  });

  it("validates a key with the account endpoint", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) =>
      String(input).endsWith("/oapi/my/info")
        ? Response.json({ recharge_credits: 0, total_bonus_credits: 10_000 })
        : new Response(null, { status: 404 }),
    );
    const provider = createXProvider({ fetch: fetchMock, sleep: noSleep });
    expect(await provider.validateCredentials({ apiKey: KEY })).toEqual({ valid: true });

    const rejecting = createXProvider({
      fetch: vi.fn<typeof fetch>(async () => new Response("{}", { status: 401 })),
      sleep: noSleep,
    });
    expect(await rejecting.validateCredentials({ apiKey: "bad" })).toMatchObject({ valid: false });
  });
});

describe("server provider credentials", () => {
  it("offers TWITTER_API_KEY for X only when twitterapi.io is selected", () => {
    expect(createServerProviderCredentials({ TWITTER_API_KEY: KEY })("x")).toEqual({ apiKey: KEY });
    expect(createServerProviderCredentials({ TWITTER_API_KEY: KEY })("reddit")).toBeUndefined();
    expect(
      createServerProviderCredentials({ TWITTER_API_PROVIDER: "socialdata", TWITTER_API_KEY: KEY })(
        "x",
      ),
    ).toBeUndefined();
    expect(createServerProviderCredentials({ TWITTER_API_KEY: "  " })("x")).toBeUndefined();
  });
});
