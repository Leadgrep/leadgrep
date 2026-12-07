import { describe, expect, it, vi } from "vitest";
import { ProviderError } from "../../errors/provider-errors";
import { createServerProviderCredentials } from "../../registry/server-credentials";
import { createRedditProvider, redditPostToPost, timeWindowFor, toRedditQuery } from "./provider";
import { mapRedditApisPost } from "./redditapis";

const KEY = "reddit-service-test-SECRET";
const NOW = new Date("2026-12-07T12:00:00Z");
const noSleep = vi.fn(async (_ms: number) => undefined);

/** A post in redditapis.com's documented (OpenAPI) and observed format. */
function apiPost(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    name: `t3_${id}`,
    title: "Looking for a CRM for a team of 5 &amp; growing",
    author: "founder_a",
    author_info: { fullname: "t2_x", premium: false, is_blocked: false, flair: null },
    permalink: `/r/smallbusiness/comments/${id}/looking_for_a_crm_for_a_team_of_5/`,
    url: `https://reddit.com/r/smallbusiness/comments/${id}/looking_for_a_crm_for_a_team_of_5/`,
    link_url: null,
    text: "We need a simple CRM. Any recommendations?&#x200B;",
    subreddit: "smallbusiness",
    upvotes: 7,
    comments: 18,
    upvote_ratio: 0.9,
    over_18: false,
    stickied: false,
    locked: false,
    archived: false,
    spoiler: false,
    is_self: true,
    is_crosspost: false,
    crosspost_origin: null,
    link_flair_text: "Question",
    link_flair_template_id: null,
    created_utc: 1796558400, // 2026-12-06T12:00:00Z
    created: "2026-12-06T12:00:00.000Z",
    is_video: null,
    video: null,
    is_gallery: null,
    gallery_images: null,
    ...overrides,
  };
}

describe("Reddit query and time window", () => {
  it("searches each keyword as an exact phrase without Reddit operators", () => {
    expect(toRedditQuery("crm alternative")).toBe('"crm alternative"');
    expect(toRedditQuery('  subreddit:sales "crm" (-spam) ')).toBe('"subreddit sales crm spam"');
    expect(toRedditQuery("OR")).toBe('"OR"');
    expect(toRedditQuery(' "" ')).toBe("");
  });

  it("uses the narrowest time filter that reaches back to since", () => {
    const ago = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);
    expect(timeWindowFor(ago(0.5), NOW)).toBe("hour");
    expect(timeWindowFor(ago(20), NOW)).toBe("day");
    expect(timeWindowFor(ago(72), NOW)).toBe("week");
    expect(timeWindowFor(ago(24 * 30), NOW)).toBe("month");
    expect(timeWindowFor(ago(24 * 200), NOW)).toBe("year");
    expect(timeWindowFor(ago(24 * 900), NOW)).toBe("all");
    expect(timeWindowFor(undefined, NOW)).toBe("week");
  });
});

describe("Reddit post mapping", () => {
  it("maps a redditapis.com post to a LeadGrep post", () => {
    expect(redditPostToPost(mapRedditApisPost(apiPost("1y1p4hj"))!, "redditapis.com")).toEqual({
      provider: "reddit",
      externalId: "1y1p4hj",
      sourceUrl:
        "https://www.reddit.com/r/smallbusiness/comments/1y1p4hj/looking_for_a_crm_for_a_team_of_5/",
      title: "Looking for a CRM for a team of 5 & growing",
      content: "We need a simple CRM. Any recommendations?",
      authorName: "founder_a",
      authorHandle: "founder_a",
      authorProfileUrl: "https://www.reddit.com/user/founder_a",
      publishedAt: new Date("2026-12-06T12:00:00.000Z"),
      metadata: {
        type: "post",
        via: "redditapis.com",
        subreddit: "smallbusiness",
        score: 7,
        numComments: 18,
        upvoteRatio: 0.9,
        flair: "Question",
      },
    });
  });

  it("uses the title for link posts and removed bodies, and keeps unsafe values out of URLs", () => {
    const link = redditPostToPost(
      mapRedditApisPost(
        apiPost("abc1", {
          is_self: false,
          text: null,
          link_url: "https://example.com/tool",
          author: "[deleted]",
          permalink: "/r/x/comments/abc1/../../evil",
        }),
      )!,
      "redditapis.com",
    )!;
    expect(link.content).toBe("Looking for a CRM for a team of 5 & growing");
    expect(link.metadata?.linkedUrl).toBe("https://example.com/tool");
    expect(link.authorHandle).toBeUndefined();
    expect(link.sourceUrl).toBe("https://www.reddit.com/comments/abc1/");

    const removed = mapRedditApisPost(apiPost("abc2", { text: "[removed]" }))!;
    expect(redditPostToPost(removed, "r")?.content).toBe(
      "Looking for a CRM for a team of 5 & growing",
    );
    const unsafeLink = redditPostToPost(
      mapRedditApisPost(apiPost("abc3", { is_self: false, link_url: "javascript:alert(1)" }))!,
      "r",
    );
    expect(unsafeLink?.metadata?.linkedUrl).toBeUndefined();
    expect(mapRedditApisPost({ id: "NOT VALID", title: "x" })).toBeNull();
    expect(mapRedditApisPost({ id: "ok1", title: "only a title" })).not.toBeNull();
  });
});

describe("Reddit provider", () => {
  it("searches each keyword over the right window, with the key in a header, then pages", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      const q = url.searchParams.get("q");
      if (q === '"need a crm"') {
        return url.searchParams.has("after")
          ? Response.json({ posts: [apiPost("p3")], after: null })
          : Response.json({ posts: [apiPost("p1"), apiPost("p2")], after: "cursor-1" });
      }
      // Same post found by a second keyword, plus one older than `since`.
      return Response.json({
        posts: [apiPost("p1"), apiPost("old1", { created_utc: 1790000000, created: null })],
        after: null,
      });
    });
    const provider = createRedditProvider({ fetch: fetchMock, sleep: noSleep, now: () => NOW });
    const result = await provider.searchPosts({
      keywords: ["need a crm", "crm recommendation", "need a crm"],
      since: new Date("2026-12-04T00:00:00Z"),
      credentials: { apiKey: KEY },
    });

    expect(result.posts.map((post) => post.externalId).sort()).toEqual(["p1", "p2", "p3"]);
    expect(result.posts[0]?.metadata?.via).toBe("redditapis.com");
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const [url, init] = fetchMock.mock.calls[0]!;
    const first = new URL(String(url));
    expect(`${first.origin}${first.pathname}`).toBe("https://api.redditapis.com/api/reddit/search");
    expect(Object.fromEntries(first.searchParams)).toEqual({
      q: '"need a crm"',
      sort: "new",
      t: "week",
      limit: "100",
      include_bodies: "true",
    });
    expect(new Headers(init!.headers).get("authorization")).toBe(`Bearer ${KEY}`);
    expect(String(url)).not.toContain(KEY);
    expect(new URL(String(fetchMock.mock.calls[1]![0])).searchParams.get("after")).toBe("cursor-1");
  });

  it("stops at 2 pages per keyword and 10 keywords per run", async () => {
    let n = 0;
    const fetchMock = vi.fn<typeof fetch>(async () =>
      Response.json({ posts: [apiPost(`p${++n}`)], after: "more" }),
    );
    await createRedditProvider({ fetch: fetchMock, sleep: noSleep, now: () => NOW }).searchPosts({
      keywords: Array.from({ length: 12 }, (_, i) => `keyword ${i}`),
      credentials: { apiKey: KEY },
    });
    expect(fetchMock).toHaveBeenCalledTimes(20);
  });

  it("retries rate limits and server errors, then explains documented errors", async () => {
    const sleep = vi.fn(async (_ms: number) => undefined);
    const responses = [
      Response.json(
        { limit: "pace", retry_after: 3 },
        { status: 429, headers: { "retry-after": "3" } },
      ),
      new Response("{}", { status: 500 }),
      Response.json({ posts: [apiPost("ok1")], after: null }),
    ];
    const result = await createRedditProvider({
      fetch: vi.fn<typeof fetch>(async () => responses.shift()!),
      sleep,
      now: () => NOW,
    }).searchPosts({ keywords: ["crm"], credentials: { apiKey: KEY } });
    expect(result.posts).toHaveLength(1);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([3_000, 2_000]);

    for (const [status, kind, message] of [
      [401, "authentication", /rejected the API key/],
      [403, "authentication", /rejected the API key/],
      [402, "invalid_request", /balance is too low/],
      [400, "invalid_request", /rejected the search/],
    ] as const) {
      const fetchMock = vi.fn<typeof fetch>(async () => new Response("{}", { status }));
      const error = await createRedditProvider({ fetch: fetchMock, sleep: noSleep })
        .searchPosts({ keywords: ["crm"], credentials: { apiKey: KEY } })
        .catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(ProviderError);
      expect(error).toMatchObject({ kind, retryable: false });
      expect((error as Error).message).toMatch(message);
      expect((error as Error).message).not.toContain(KEY);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    }
  });

  it("requires a key, a known service and a keyword", async () => {
    const provider = createRedditProvider({ fetch: vi.fn(), sleep: noSleep });
    await expect(provider.searchPosts({ keywords: ["crm"] })).rejects.toMatchObject({
      kind: "not_configured",
    });
    await expect(
      provider.searchPosts({
        keywords: ["crm"],
        credentials: { apiKey: KEY, configuration: { service: "pushshift" } },
      }),
    ).rejects.toMatchObject({ kind: "invalid_request" });
    await expect(
      provider.searchPosts({ keywords: ['""', " "], credentials: { apiKey: KEY } }),
    ).rejects.toMatchObject({ kind: "invalid_request" });
  });

  it("checks a key with the free account endpoint", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      Response.json({ credits_remaining: 0.5, reads_remaining: 1000 }),
    );
    expect(
      await createRedditProvider({ fetch: fetchMock, sleep: noSleep }).validateCredentials({
        apiKey: KEY,
      }),
    ).toEqual({ valid: true });
    expect(String(fetchMock.mock.calls[0]![0])).toBe("https://api.redditapis.com/account/me");

    const rejecting = createRedditProvider({
      fetch: vi.fn<typeof fetch>(async () =>
        Response.json({ error: "Invalid API key" }, { status: 401 }),
      ),
      sleep: noSleep,
    });
    expect(await rejecting.validateCredentials({ apiKey: "bad" })).toMatchObject({ valid: false });
  });

  it("offers REDDIT_API_KEY to workspaces without their own key", () => {
    const lookup = createServerProviderCredentials({ REDDIT_API_KEY: " rk " });
    expect(lookup("reddit")).toEqual({ apiKey: "rk", configuration: { service: "redditapis" } });
    expect(createServerProviderCredentials({})("reddit")).toBeUndefined();
  });
});
