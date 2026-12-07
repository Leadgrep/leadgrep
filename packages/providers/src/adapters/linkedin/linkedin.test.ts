import { describe, expect, it, vi } from "vitest";
import { ProviderError } from "../../errors/provider-errors";
import { createServerProviderCredentials } from "../../registry/server-credentials";
import { createLinkedInProvider, linkedInPostToPost, toLinkedInQuery } from "./provider";
import { datePostedFor, mapSocialCrawlItem } from "./socialcrawl";

const KEY = "socialcrawl-test-SECRET";
const NOW = new Date("2026-12-08T12:00:00Z");
const noSleep = vi.fn(async (_ms: number) => undefined);

/** A search row in SocialCrawl's documented (OpenAPI) and observed format. */
function apiItem(id: string, overrides: Record<string, unknown> = {}) {
  return {
    post: {
      id,
      url: `https://www.linkedin.com/feed/update/urn:li:activity:${id}`,
      content: {
        text: "We need a CRM for a 5-person sales team. Any recommendations?",
        media_urls: null,
        thumbnail_url: null,
        duration_seconds: null,
      },
      author: {
        username: "jane-founder",
        display_name: "Jane Founder",
        avatar_url: "https://media.licdn.com/dms/image/x.jpg",
        verified: null,
      },
      engagement: { views: null, likes: 12, comments: 4, shares: 1, saves: null },
      flags: { nsfw: null, spoiler: null, pinned: null, deleted: false },
      published_at: "2026-12-07T21:27:36.446Z",
      ext: {
        author_url: "https://www.linkedin.com/in/jane-founder?trk=public_post",
        author_headline: "Founder at Acme",
        author_type: "person",
        author_urn: null,
        share_urn: `urn:li:ugcPost:${id}`,
        reaction_counts: [{ count: 12, type: "LIKE" }],
      },
      ...overrides,
    },
    computed: { language: "en" },
  };
}

function page(items: unknown[], next: string | null = null, pageSize = 10) {
  return {
    success: true,
    platform: "linkedin",
    endpoint: "/v1/linkedin/search/posts",
    data: { items, total: items.length },
    credits_used: 5,
    credits_remaining: 90,
    cached: false,
    request_id: "req_1",
    pagination: { next_cursor: next, has_more: next != null, page_size: pageSize },
  };
}

const tenItems = (prefix: string) =>
  Array.from({ length: 10 }, (_, i) => apiItem(`${prefix}${String(i).padStart(2, "0")}`));

describe("LinkedIn query and date filter", () => {
  it("searches each keyword as a lower-case phrase without operators", () => {
    expect(toLinkedInQuery("Need a CRM")).toBe('"need a crm"');
    expect(toLinkedInQuery('crm OR "hubspot" (-spam)')).toBe('"crm or hubspot spam"');
    expect(toLinkedInQuery(' "" ')).toBe("");
  });

  it("uses LinkedIn's narrowest date filter that reaches back to since", () => {
    const ago = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);
    expect(datePostedFor(ago(20), NOW)).toBe("past_24h");
    expect(datePostedFor(ago(72), NOW)).toBe("past_week");
    expect(datePostedFor(ago(24 * 30), NOW)).toBe("past_month");
    expect(datePostedFor(ago(24 * 60), NOW)).toBeUndefined();
    expect(datePostedFor(undefined, NOW)).toBe("past_week");
  });
});

describe("LinkedIn post mapping", () => {
  it("maps a SocialCrawl row to a LeadGrep post", () => {
    expect(
      linkedInPostToPost(mapSocialCrawlItem(apiItem("7535817314307358722"))!, "SocialCrawl"),
    ).toEqual({
      provider: "linkedin",
      externalId: "7535817314307358722",
      sourceUrl: "https://www.linkedin.com/feed/update/urn:li:activity:7535817314307358722",
      content: "We need a CRM for a 5-person sales team. Any recommendations?",
      authorName: "Jane Founder",
      authorHandle: "jane-founder",
      authorProfileUrl: "https://www.linkedin.com/in/jane-founder",
      publishedAt: new Date("2026-12-07T21:27:36.446Z"),
      metadata: {
        type: "post",
        via: "SocialCrawl",
        authorHeadline: "Founder at Acme",
        authorType: "person",
        likes: 12,
        numComments: 4,
        shares: 1,
      },
    });
  });

  it("drops deleted, empty and malformed rows and distrusts unexpected links", () => {
    expect(
      mapSocialCrawlItem(apiItem("7535817314307358722", { flags: { deleted: true } })),
    ).toBeNull();
    expect(mapSocialCrawlItem({ post: { id: "not-numeric" } })).toBeNull();
    const empty = mapSocialCrawlItem(apiItem("7535817314307358723", { content: { text: "  " } }))!;
    expect(linkedInPostToPost(empty, "s")).toBeNull();

    const odd = linkedInPostToPost(
      mapSocialCrawlItem(
        apiItem("7535817314307358724", {
          url: "https://evil.example/linkedin.com/posts/x",
          published_at: 1796688000,
          author: { username: "bad handle!", display_name: null },
          ext: { author_url: "javascript:alert(1)", author_type: "robot" },
        }),
      )!,
      "s",
    )!;
    expect(odd.sourceUrl).toBe(
      "https://www.linkedin.com/feed/update/urn:li:activity:7535817314307358724/",
    );
    expect(odd.publishedAt).toEqual(new Date(1796688000 * 1000));
    expect(odd.authorHandle).toBeUndefined();
    expect(odd.authorName).toBeUndefined();
    expect(odd.authorProfileUrl).toBeUndefined();
    expect(odd.metadata?.authorType).toBeUndefined();
  });
});

describe("LinkedIn provider", () => {
  it("searches each keyword newest first since the cursor, with the key in a header, then pages", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      if (url.searchParams.get("query") === '"need a crm"') {
        return url.searchParams.has("cursor")
          ? Response.json(page([apiItem("3000000001")]))
          : Response.json(page(tenItems("10000000"), "cursor-1"));
      }
      // Same post found by a second keyword, plus one older than `since`.
      return Response.json(
        page([
          apiItem("1000000000"),
          apiItem("2000000001", { published_at: "2026-11-01T00:00:00Z" }),
        ]),
      );
    });
    const provider = createLinkedInProvider({ fetch: fetchMock, sleep: noSleep, now: () => NOW });
    const since = new Date("2026-12-05T00:00:00Z");
    const result = await provider.searchPosts({
      keywords: ["need a CRM", "crm recommendation", "need a crm"],
      since,
      credentials: { apiKey: KEY },
    });

    expect(result.posts).toHaveLength(11);
    expect(result.posts.map((post) => post.externalId)).not.toContain("2000000001");
    expect(result.posts[0]?.metadata?.via).toBe("SocialCrawl");
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const [url, init] = fetchMock.mock.calls[0]!;
    const first = new URL(String(url));
    expect(`${first.origin}${first.pathname}`).toBe(
      "https://www.socialcrawl.dev/v1/linkedin/search/posts",
    );
    expect(Object.fromEntries(first.searchParams)).toEqual({
      query: '"need a crm"',
      sort_by: "date_posted",
      date_posted: "past_week",
      since: since.toISOString(),
      judgments: "off",
    });
    expect(new Headers(init!.headers).get("x-api-key")).toBe(KEY);
    expect(String(url)).not.toContain(KEY);
    expect(new URL(String(fetchMock.mock.calls[1]![0])).searchParams.get("cursor")).toBe(
      "cursor-1",
    );
  });

  it("stops at 2 pages per keyword, 5 keywords per run, and after a page cut short", async () => {
    let n = 0;
    const fetchMock = vi.fn<typeof fetch>(async () =>
      Response.json(page(tenItems(`${1000 + ++n}`), "more")),
    );
    await createLinkedInProvider({ fetch: fetchMock, sleep: noSleep, now: () => NOW }).searchPosts({
      keywords: Array.from({ length: 7 }, (_, i) => `keyword ${i}`),
      limit: 500,
      credentials: { apiKey: KEY },
    });
    expect(fetchMock).toHaveBeenCalledTimes(10);

    // Paging stops once the run holds `limit` posts, so no paid post is dropped.
    const capped = vi.fn<typeof fetch>(async () =>
      Response.json(page(tenItems(`${2000 + ++n}`), "more")),
    );
    const result = await createLinkedInProvider({
      fetch: capped,
      sleep: noSleep,
      now: () => NOW,
    }).searchPosts({
      keywords: ["need a crm", "crm alternative"],
      limit: 15,
      credentials: { apiKey: KEY },
    });
    expect(capped).toHaveBeenCalledTimes(2);
    expect(result.posts).toHaveLength(15);

    const shortPage = vi.fn<typeof fetch>(async () =>
      Response.json(page([apiItem("4000000001")], "more")),
    );
    await createLinkedInProvider({ fetch: shortPage, sleep: noSleep, now: () => NOW }).searchPosts({
      keywords: ["need a crm"],
      credentials: { apiKey: KEY },
    });
    expect(shortPage).toHaveBeenCalledTimes(1);
  });

  it("backfills by relevance over the whole window, up to 3 pages per keyword", async () => {
    let n = 0;
    const fetchMock = vi.fn<typeof fetch>(async () =>
      // A short page does not end a relevance-ordered backfill: later pages may still match.
      Response.json(page(tenItems(`${3000 + ++n}`).slice(0, 7), "more")),
    );
    const since = new Date("2026-11-08T12:00:00Z");
    const result = await createLinkedInProvider({
      fetch: fetchMock,
      sleep: noSleep,
      now: () => NOW,
    }).searchPosts({
      keywords: ["recommend a crm", "switching crm"],
      since,
      mode: "backfill",
      limit: 100,
      credentials: { apiKey: KEY },
    });
    expect(fetchMock).toHaveBeenCalledTimes(6);
    expect(result.posts).toHaveLength(42);
    const first = new URL(String(fetchMock.mock.calls[0]![0]));
    expect(first.searchParams.get("sort_by")).toBe("relevance");
    expect(first.searchParams.get("date_posted")).toBe("past_month");
    expect(first.searchParams.get("since")).toBe(since.toISOString());
    expect(new URL(String(fetchMock.mock.calls[1]![0])).searchParams.get("cursor")).toBe("more");
  });

  it("retries rate limits and server errors, then explains documented errors", async () => {
    const sleep = vi.fn(async (_ms: number) => undefined);
    const responses = [
      Response.json(
        { success: false, error: { type: "RATE_LIMITED" } },
        { status: 429, headers: { "retry-after": "3" } },
      ),
      Response.json({ success: false, error: { type: "UPSTREAM_ERROR" } }, { status: 502 }),
      Response.json(page([apiItem("5000000001")])),
    ];
    const result = await createLinkedInProvider({
      fetch: vi.fn<typeof fetch>(async () => responses.shift()!),
      sleep,
      now: () => NOW,
    }).searchPosts({ keywords: ["need a crm"], credentials: { apiKey: KEY } });
    expect(result.posts).toHaveLength(1);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([3_000, 2_000]);

    for (const [status, kind, message] of [
      [401, "authentication", /rejected the API key/],
      [402, "invalid_request", /balance is too low/],
      [400, "invalid_request", /rejected the search/],
    ] as const) {
      const fetchMock = vi.fn<typeof fetch>(
        async () => new Response('{"success":false}', { status }),
      );
      const error = await createLinkedInProvider({ fetch: fetchMock, sleep: noSleep })
        .searchPosts({ keywords: ["need a crm"], credentials: { apiKey: KEY } })
        .catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(ProviderError);
      expect(error).toMatchObject({ kind, retryable: false });
      expect((error as Error).message).toMatch(message);
      expect((error as Error).message).not.toContain(KEY);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    }

    const unexpected = await createLinkedInProvider({
      fetch: vi.fn<typeof fetch>(async () => Response.json({ success: false })),
      sleep: noSleep,
    })
      .searchPosts({ keywords: ["need a crm"], credentials: { apiKey: KEY } })
      .catch((caught: unknown) => caught);
    expect(unexpected).toMatchObject({ kind: "unavailable", retryable: false });
  });

  it("reads a page emptied by since (free, page_size 0) as the end of results", async () => {
    // Observed SocialCrawl response when every row falls outside the since window.
    const emptied = {
      success: true,
      platform: "linkedin",
      endpoint: "/v1/linkedin/search/posts",
      data: {
        items: [],
        total: 2,
        dropped: 0,
        _warnings: ["This page was free, because every row on it fell outside your since window."],
        empty_reason: "window_filtered",
      },
      credits_used: 0,
      cached: false,
      pagination: { next_cursor: null, has_more: false, page_size: 0, next_page_credits: null },
      credits_remaining: 15,
    };
    const fetchMock = vi.fn<typeof fetch>(async (input) =>
      new URL(String(input)).searchParams.has("cursor")
        ? Response.json(emptied)
        : Response.json(page(tenItems("60000000"), "cursor-1")),
    );
    const result = await createLinkedInProvider({
      fetch: fetchMock,
      sleep: noSleep,
      now: () => NOW,
    }).searchPosts({ keywords: ["need a crm"], credentials: { apiKey: KEY } });
    expect(result.posts).toHaveLength(10);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("requires a key, a known service and a keyword", async () => {
    const provider = createLinkedInProvider({ fetch: vi.fn(), sleep: noSleep });
    await expect(provider.searchPosts({ keywords: ["crm"] })).rejects.toMatchObject({
      kind: "not_configured",
    });
    await expect(
      provider.searchPosts({
        keywords: ["need a crm"],
        credentials: { apiKey: KEY, configuration: { service: "brightdata" } },
      }),
    ).rejects.toMatchObject({ kind: "invalid_request" });
    await expect(
      provider.searchPosts({ keywords: ['""', " ", "ab"], credentials: { apiKey: KEY } }),
    ).rejects.toMatchObject({ kind: "invalid_request" });
  });

  it("checks a key with the free balance endpoint", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      Response.json({ success: true, data: { balance: 90 } }),
    );
    expect(
      await createLinkedInProvider({ fetch: fetchMock, sleep: noSleep }).validateCredentials({
        apiKey: KEY,
      }),
    ).toEqual({ valid: true });
    expect(String(fetchMock.mock.calls[0]![0])).toBe(
      "https://www.socialcrawl.dev/v1/credits/balance",
    );

    const rejecting = createLinkedInProvider({
      fetch: vi.fn<typeof fetch>(async () =>
        Response.json({ success: false, error: { type: "MISSING_API_KEY" } }, { status: 401 }),
      ),
      sleep: noSleep,
    });
    expect(await rejecting.validateCredentials({ apiKey: "bad" })).toMatchObject({
      valid: false,
    });
  });

  it("offers SOCIALCRAWL_API_TOKEN to workspaces without their own key", () => {
    const lookup = createServerProviderCredentials({ SOCIALCRAWL_API_TOKEN: " sc " });
    expect(lookup("linkedin")).toEqual({
      apiKey: "sc",
      configuration: { service: "socialcrawl" },
    });
    expect(createServerProviderCredentials({})("linkedin")).toBeUndefined();
  });
});
