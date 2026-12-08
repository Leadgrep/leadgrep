import { describe, expect, it, vi } from "vitest";
import { ProviderError } from "../../errors/provider-errors";
import { createServerProviderCredentials, serverXService } from "../../registry/server-credentials";
import { createXProvider } from "./provider";
import { buildXQueries, parseXDate, toXTerm, tweetToPost } from "./shared";
import { mapSocialDataTweet } from "./socialdata";
import { mapTwexTweet } from "./twexapi";
import { mapTwitterApiTweet } from "./twitterapi";

const KEY = "x-service-test-SECRET";
const noSleep = vi.fn(async (_ms: number) => undefined);

// Synthetic tweets in each service's documented/observed format. Same tweet in all three.
const ID = "2129704173835018246";

function twitterApiTweet(id = ID, overrides: Record<string, unknown> = {}) {
  return {
    type: "tweet",
    id,
    text: "Looking for a simple CRM &amp; pipeline tool https://t.co/abc",
    createdAt: "Sun Dec 06 22:26:57 +0000 2026",
    lang: "en",
    likeCount: 3,
    retweetCount: 1,
    replyCount: 2,
    viewCount: 39,
    isReply: false,
    isRetweet: false,
    isQuote: false,
    inReplyToUsername: null,
    conversationId: id,
    author: { userName: "founder_a", name: "Founder A", followers: 46 },
    entities: { urls: [{ url: "https://t.co/abc", expanded_url: "https://example.com/crm" }] },
    quoted_tweet: null,
    retweeted_tweet: null,
    ...overrides,
  };
}

function socialDataTweet(id = ID, overrides: Record<string, unknown> = {}) {
  return {
    tweet_created_at: "2026-12-06T22:26:57.000000Z",
    id: Number(id), // lossy on purpose, like the real API: must be ignored
    id_str: id,
    conversation_id_str: id,
    text: null,
    full_text: "Looking for a simple CRM &amp; pipeline tool https://t.co/abc",
    in_reply_to_status_id_str: null,
    in_reply_to_screen_name: null,
    is_quote_status: false,
    quoted_status: null,
    retweeted_status: null,
    quote_count: 0,
    reply_count: 2,
    retweet_count: 1,
    favorite_count: 3,
    views_count: 39,
    lang: "en",
    user: { id_str: "1", screen_name: "founder_a", name: "Founder A", followers_count: 46 },
    entities: { urls: [{ url: "https://t.co/abc", expanded_url: "https://example.com/crm" }] },
    ...overrides,
  };
}

function twexTweet(id = ID, overrides: Record<string, unknown> = {}) {
  return {
    tweet_id: id,
    id,
    text: "Looking for a simple CRM &amp; pipeline tool https://t.co/abc",
    full_text: "Looking for a simple CRM &amp; pipeline tool https://t.co/abc",
    created_at: "Sun Dec 06 22:26:57 +0000 2026",
    created_at_datetime: "2026-12-06T22:26:57.000Z",
    favorite_count: 3,
    retweet_count: 1,
    reply_count: 2,
    view_count: "39",
    in_reply_to: null,
    in_reply_to_screen_name: null,
    is_quote_status: false,
    quote: null,
    retweeted_tweet: null,
    lang: "en",
    urls: ["https://example.com/crm"],
    user: { id: "1", screen_name: "founder_a", name: "Founder A", followers_count: 46 },
    ...overrides,
  };
}

describe("X query building", () => {
  it("quotes phrases, strips query syntax from keywords and adds exclusions and since_time", () => {
    expect(toXTerm("crm alternative")).toBe('"crm alternative"');
    expect(toXTerm('  (from:elonmusk) "crm" -spam ')).toBe('"elonmusk crm spam"');
    expect(toXTerm("OR")).toBe('"OR"');
    expect(
      buildXQueries(["simple crm", "crm", "crm"], {
        excludedKeywords: ["job"],
        since: new Date("2026-12-01T00:00:00Z"),
      }),
    ).toEqual(['("simple crm" OR crm) -job since_time:1796083200']);
  });

  it("splits long keyword lists to stay within 512 characters", () => {
    const keywords = Array.from({ length: 10 }, (_, i) => `keyword number ${i} ${"x".repeat(60)}`);
    const queries = buildXQueries(keywords, { since: new Date() });
    expect(queries.length).toBeGreaterThan(1);
    for (const query of queries) expect(query.length).toBeLessThanOrEqual(512);
    expect(queries.join(" ").match(/keyword number/g)).toHaveLength(10);
  });

  it("parses X's classic dates and ISO dates with microseconds", () => {
    expect(parseXDate("Sat Dec 05 15:24:15 +0530 2026")?.toISOString()).toBe(
      "2026-12-05T09:54:15.000Z",
    );
    expect(parseXDate("2026-12-06T22:26:57.000000Z")?.toISOString()).toBe(
      "2026-12-06T22:26:57.000Z",
    );
    expect(parseXDate("not a date")).toBeUndefined();
  });
});

describe("each service's tweet format", () => {
  const expected = {
    provider: "x",
    externalId: ID,
    sourceUrl: `https://x.com/founder_a/status/${ID}`,
    content: "Looking for a simple CRM & pipeline tool https://example.com/crm",
    authorName: "Founder A",
    authorHandle: "founder_a",
    authorProfileUrl: "https://x.com/founder_a",
    publishedAt: new Date("2026-12-06T22:26:57.000Z"),
  };
  const metadata = {
    type: "post",
    likes: 3,
    reposts: 1,
    replies: 2,
    views: 39,
    lang: "en",
    authorFollowers: 46,
    links: ["https://example.com/crm"],
  };

  it("maps twitterapi.io, SocialData and TwexAPI tweets to the same post", () => {
    expect(tweetToPost(mapTwitterApiTweet(twitterApiTweet())!, "twitterapi.io")).toEqual({
      ...expected,
      metadata: { ...metadata, via: "twitterapi.io", conversationId: ID },
    });
    expect(tweetToPost(mapSocialDataTweet(socialDataTweet())!, "SocialData")).toEqual({
      ...expected,
      metadata: { ...metadata, via: "SocialData", conversationId: ID },
    });
    // TwexAPI reports expanded URLs without the matching t.co link, so the text keeps t.co.
    expect(tweetToPost(mapTwexTweet(twexTweet())!, "TwexAPI")).toEqual({
      ...expected,
      content: "Looking for a simple CRM & pipeline tool https://t.co/abc",
      metadata: { ...metadata, via: "TwexAPI" },
    });
  });

  it("keeps tweets with missing optional fields", () => {
    const sparse = mapSocialDataTweet({
      id_str: "5",
      full_text: "Need a CRM",
      user: { screen_name: "a" },
    });
    expect(tweetToPost(sparse!, "SocialData")).toMatchObject({
      externalId: "5",
      content: "Need a CRM",
    });
    expect(mapTwexTweet({ tweet_id: "6", text: "Need a CRM" })).not.toBeNull();
    expect(mapTwitterApiTweet({ id: "7", text: "Need a CRM" })).not.toBeNull();
  });

  it("marks replies and quotes, skips retweets and malformed ids", () => {
    const reply = mapSocialDataTweet(
      socialDataTweet(ID, {
        in_reply_to_status_id_str: "1",
        in_reply_to_screen_name: "someone",
        is_quote_status: true,
        quoted_status: { full_text: "Which CRM?" },
      }),
    )!;
    expect(tweetToPost(reply, "SocialData")?.metadata).toMatchObject({
      type: "reply",
      inReplyTo: "someone",
      quotedText: "Which CRM?",
    });
    expect(
      tweetToPost(mapTwexTweet(twexTweet(ID, { retweeted_tweet: {} }))!, "TwexAPI"),
    ).toBeNull();
    expect(
      tweetToPost(mapTwitterApiTweet(twitterApiTweet(ID, { isRetweet: true }))!, "t"),
    ).toBeNull();
    expect(mapSocialDataTweet({ id: 123, full_text: "number id only" })).toBeNull();
    const odd = tweetToPost(
      mapTwexTweet(twexTweet("4", { user: { id: "1", screen_name: "evil/../x", name: "E" } }))!,
      "TwexAPI",
    );
    expect(odd?.sourceUrl).toBe("https://x.com/i/status/4");
    expect(odd?.authorProfileUrl).toBeUndefined();
  });
});

/** A fake fetch per service that answers like the real API (one page, then the end). */
function serviceFetch(service: "twitterapi" | "socialdata" | "twexapi") {
  return vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input));
    if (service === "twitterapi") {
      const first = url.searchParams.get("cursor") === "";
      return Response.json({
        tweets: first ? [twitterApiTweet("1"), twitterApiTweet("2")] : [twitterApiTweet("3")],
        has_next_page: first,
        next_cursor: first ? "c2" : "",
      });
    }
    if (service === "socialdata") {
      const first = !url.searchParams.has("cursor");
      return Response.json({
        tweets: first ? [socialDataTweet("1"), socialDataTweet("2")] : [socialDataTweet("3")],
        next_cursor: first ? "c2" : null,
      });
    }
    const body = JSON.parse(String(init!.body)) as { next_cursor: string };
    const first = body.next_cursor === "";
    const pages: Record<string, unknown[]> = {
      "": [twexTweet("1"), twexTweet("2")],
      c2: [twexTweet("3")],
      c3: [],
    };
    return Response.json({
      code: 200,
      msg: "success",
      data: pages[body.next_cursor] ?? [],
      // TwexAPI may keep saying true after the last page: an empty page ends paging.
      has_next_page: true,
      next_cursor: first ? "c2" : "c3",
    });
  });
}

describe("X provider", () => {
  it.each([
    ["twitterapi", "https://api.twitterapi.io/twitter/tweet/advanced_search", "x-api-key", KEY],
    ["socialdata", "https://api.socialdata.tools/twitter/search", "authorization", `Bearer ${KEY}`],
    [
      "twexapi",
      "https://api.twexapi.io/twitter/advanced_search/page",
      "authorization",
      `Bearer ${KEY}`,
    ],
  ] as const)(
    "searches through %s with the key in a header and pages through results",
    async (service, endpoint, header, headerValue) => {
      const fetchMock = serviceFetch(service);
      const provider = createXProvider({ fetch: fetchMock, sleep: noSleep });
      const result = await provider.searchPosts({
        keywords: ["simple crm"],
        since: new Date("2026-12-01T00:00:00Z"),
        credentials: { apiKey: KEY, configuration: { service } },
      });
      expect(result.posts.map((post) => post.externalId).sort()).toEqual(["1", "2", "3"]);
      expect(result.posts[0]?.metadata?.via).toBe(
        provider.metadata.configFields[0]!.options!.find((o) => o.value === service)!.label,
      );

      const [url, init] = fetchMock.mock.calls[0]!;
      const first = new URL(String(url));
      expect(`${first.origin}${first.pathname}`).toBe(endpoint);
      expect(new Headers(init!.headers).get(header)).toBe(headerValue);
      expect(String(url)).not.toContain(KEY);
      const query =
        service === "twexapi"
          ? (JSON.parse(String(init!.body)) as { searchTerms: string[] }).searchTerms[0]
          : (first.searchParams.get("query") ?? "");
      expect(query).toBe('"simple crm" since_time:1796083200');
      // twitterapi.io and SocialData say when there is no next page; TwexAPI may not, so its empty
      // third page ends paging.
      expect(fetchMock).toHaveBeenCalledTimes(service === "twexapi" ? 3 : 2);
    },
  );

  it("uses twitterapi.io for keys saved before the service choice existed", async () => {
    const fetchMock = serviceFetch("twitterapi");
    await createXProvider({ fetch: fetchMock, sleep: noSleep }).searchPosts({
      keywords: ["crm"],
      credentials: { apiKey: KEY },
    });
    expect(String(fetchMock.mock.calls[0]![0])).toContain("api.twitterapi.io");
  });

  it("rejects an unknown service and a missing key or keyword", async () => {
    const provider = createXProvider({ fetch: vi.fn(), sleep: noSleep });
    await expect(
      provider.searchPosts({
        keywords: ["crm"],
        credentials: { apiKey: KEY, configuration: { service: "nitter" } },
      }),
    ).rejects.toMatchObject({ kind: "invalid_request", message: /Unknown X search service/ });
    await expect(provider.searchPosts({ keywords: ["crm"] })).rejects.toMatchObject({
      kind: "not_configured",
    });
    await expect(
      provider.searchPosts({ keywords: ["  ", '""'], credentials: { apiKey: KEY } }),
    ).rejects.toMatchObject({ kind: "invalid_request" });
  });

  it("stops at the page cap", async () => {
    let n = 0;
    const fetchMock = vi.fn<typeof fetch>(async () =>
      Response.json({ tweets: [socialDataTweet(String(++n))], next_cursor: "more" }),
    );
    const result = await createXProvider({ fetch: fetchMock, sleep: noSleep }).searchPosts({
      keywords: ["crm"],
      credentials: { apiKey: KEY, configuration: { service: "socialdata" } },
    });
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(result.posts).toHaveLength(5);
  });

  it("retries 429 and 5xx a few times, spaced by the service's delay", async () => {
    const sleep = vi.fn(async (_ms: number) => undefined);
    const responses = [
      Response.json(
        { status: "error", message: "Failed to fetch data from Twitter" },
        { status: 500 },
      ),
      Response.json({ code: 429, msg: "Request failed", data: [] }, { status: 429 }),
      Response.json({ tweets: [socialDataTweet("7")], next_cursor: null }),
    ];
    const fetchMock = vi.fn<typeof fetch>(async () => responses.shift()!);
    const result = await createXProvider({ fetch: fetchMock, sleep }).searchPosts({
      keywords: ["crm"],
      credentials: { apiKey: KEY, configuration: { service: "socialdata" } },
    });
    expect(result.posts).toHaveLength(1);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([3_000, 3_000]);

    const alwaysDown = vi.fn<typeof fetch>(async () => new Response(null, { status: 503 }));
    const error = await createXProvider({ fetch: alwaysDown, sleep })
      .searchPosts({ keywords: ["crm"], credentials: { apiKey: KEY } })
      .catch((caught: unknown) => caught);
    expect(error).toMatchObject({ kind: "unavailable", retryable: true });
    expect(alwaysDown).toHaveBeenCalledTimes(4);
  });

  it.each([
    ["twitterapi", 401, "authentication", /twitterapi\.io rejected the API key/],
    ["twitterapi", 402, "invalid_request", /out of credits/],
    ["socialdata", 401, "authentication", /SocialData rejected the API key/],
    ["socialdata", 402, "invalid_request", /balance is too low/],
    ["socialdata", 422, "invalid_request", /search query/],
    ["twexapi", 401, "authentication", /TwexAPI rejected the API key/],
    ["twexapi", 403, "invalid_request", /out of credits or restricted/],
  ] as const)("explains %s HTTP %i without retrying", async (service, status, kind, message) => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response("{}", { status }));
    const error = await createXProvider({ fetch: fetchMock, sleep: noSleep })
      .searchPosts({ keywords: ["crm"], credentials: { apiKey: KEY, configuration: { service } } })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({ kind, retryable: false });
    expect((error as Error).message).toMatch(message);
    expect((error as Error).message).not.toContain(KEY);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["twitterapi", "https://api.twitterapi.io/oapi/my/info", { recharge_credits: 0 }],
    [
      "socialdata",
      "https://api.socialdata.tools/twitter/search",
      { tweets: [], next_cursor: null },
    ],
    ["twexapi", "https://api.twexapi.io/balance", { code: 200, msg: "success", data: 20000 }],
  ] as const)("checks a %s key cheaply", async (service, endpoint, body) => {
    const fetchMock = vi.fn<typeof fetch>(async () => Response.json(body));
    const provider = createXProvider({ fetch: fetchMock, sleep: noSleep });
    expect(await provider.validateCredentials({ apiKey: KEY, configuration: { service } })).toEqual(
      { valid: true },
    );
    const url = new URL(String(fetchMock.mock.calls[0]![0]));
    expect(`${url.origin}${url.pathname}`).toBe(endpoint);
    if (service === "socialdata") {
      // A search that cannot match anything: SocialData does not charge empty results.
      const since = Number(/since_time:(\d+)/.exec(url.searchParams.get("query") ?? "")?.[1]);
      expect(since * 1000).toBeGreaterThan(Date.now());
    }

    const rejecting = createXProvider({
      fetch: vi.fn<typeof fetch>(async () => new Response("{}", { status: 401 })),
      sleep: noSleep,
    });
    expect(
      await rejecting.validateCredentials({ apiKey: "bad", configuration: { service } }),
    ).toMatchObject({ valid: false });
  });

  it("offers the services as a choice in its settings", () => {
    const field = createXProvider().metadata.configFields[0]!;
    expect(field).toMatchObject({ key: "service", defaultValue: "socialcrawl" });
    expect(field.options?.map((option) => option.label)).toEqual([
      "SocialCrawl",
      "twitterapi.io",
      "SocialData",
      "TwexAPI",
    ]);
  });
});

describe("server X credentials", () => {
  it("uses TWITTER_API_PROVIDER, else the first service with a key", () => {
    expect(serverXService({ SOCIALDATA_API_KEY: "sd", TWEX_API_KEY: "tw" })).toEqual({
      service: "socialdata",
      apiKey: "sd",
    });
    expect(
      serverXService({
        TWITTER_API_PROVIDER: "twexapi",
        TWITTER_API_KEY: "ta",
        TWEX_API_KEY: "tw",
      }),
    ).toEqual({ service: "twexapi", apiKey: "tw" });
    // The chosen service has no key: no server key (never another service's key).
    expect(
      serverXService({ TWITTER_API_PROVIDER: "socialdata", TWITTER_API_KEY: "ta" }),
    ).toBeUndefined();
    expect(serverXService({ TWITTER_API_KEY: "  " })).toBeUndefined();

    const lookup = createServerProviderCredentials({ TWEX_API_KEY: "tw" });
    expect(lookup("x")).toEqual({ apiKey: "tw", configuration: { service: "twexapi" } });
    expect(lookup("reddit")).toBeUndefined();
  });
});
