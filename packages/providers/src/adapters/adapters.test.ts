import { describe, expect, it, vi } from "vitest";
import { isProviderError } from "../errors/provider-errors";
import { createBuiltinProviderRegistry } from "../registry/builtin";
import { createHackerNewsProvider, normalizeHackerNewsHit, toAlgoliaQuery } from "./hackernews";
import { createMockProvider, MOCK_LABEL } from "./mock";

const SINCE = new Date("2026-12-01T00:00:00Z");

function hit(id: string, overrides: Record<string, unknown> = {}) {
  return {
    objectID: id,
    created_at_i: 1_796_385_201 + Number(id),
    author: "pg",
    _tags: ["comment", `story_${id}`],
    comment_text: "<p>Any <i>good</i> CRM alternative?</p><p>We&#x27;d pay &amp; switch.</p>",
    story_title: "Ask HN: CRM?",
    story_url: "javascript:alert(1)",
    story_id: 1,
    ...overrides,
  };
}

function fakeFetch(pages: Record<string, unknown[]>, status = 200) {
  return vi.fn(async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const query = (url.searchParams.get("query") ?? "").replace(/"/g, "");
    return new Response(JSON.stringify({ hits: pages[query] ?? [] }), {
      status,
      headers: { "content-type": "application/json" },
    });
  });
}

describe("Hacker News adapter", () => {
  it("normalizes comments: HTML to text, safe URLs, author links", () => {
    const post = normalizeHackerNewsHit(hit("1") as never)!;
    expect(post).toMatchObject({
      provider: "hackernews",
      externalId: "1",
      sourceUrl: "https://news.ycombinator.com/item?id=1",
      title: undefined,
      content: "Any good CRM alternative?\n\nWe'd pay & switch.",
      authorHandle: "pg",
      authorProfileUrl: "https://news.ycombinator.com/user?id=pg",
      metadata: { type: "comment", storyTitle: "Ask HN: CRM?", storyId: "1" },
    });
    expect(post.metadata).not.toHaveProperty("linkedUrl");
  });

  it("uses the title as content for link-only stories and skips empty items", () => {
    const story = normalizeHackerNewsHit({
      ...hit("2"),
      _tags: ["story"],
      title: "Show HN: An open-source CRM",
      url: "https://example.com/crm",
      comment_text: null,
      points: 12,
    } as never)!;
    expect(story).toMatchObject({
      title: "Show HN: An open-source CRM",
      content: "Show HN: An open-source CRM",
      metadata: { type: "story", points: 12, linkedUrl: "https://example.com/crm" },
    });
    expect(normalizeHackerNewsHit({ ...hit("3"), comment_text: "" } as never)).toBeNull();
  });

  it("searches each keyword with strict matching and merges results newest first", async () => {
    const fetch = fakeFetch({
      "crm alternative": [hit("1"), hit("2")],
      "customer database": [hit("2"), hit("3"), { broken: true }],
    });
    const provider = createHackerNewsProvider({ fetch });
    const result = await provider.searchPosts({
      keywords: ["crm alternative", " customer database ", "crm alternative", ""],
      since: SINCE,
      limit: 2,
    });

    expect(fetch).toHaveBeenCalledTimes(2);
    const url = new URL(String(fetch.mock.calls[0]?.[0]));
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      query: '"crm alternative"',
      advancedSyntax: "true",
      tags: "(story,comment)",
      typoTolerance: "false",
      restrictSearchableAttributes: "title,story_text,comment_text",
      numericFilters: `created_at_i>${SINCE.getTime() / 1000}`,
      hitsPerPage: "2",
    });
    expect(result.posts.map((p) => p.externalId)).toEqual(["3", "2"]);
    expect(result.latestPublishedAt).toEqual(new Date((1_796_385_201 + 3) * 1000));
  });

  it("maps HTTP errors to retryable provider errors", async () => {
    const provider = createHackerNewsProvider({ fetch: fakeFetch({}, 503) });
    const error = await provider.searchPosts({ keywords: ["crm"] }).catch((e: unknown) => e);
    expect(isProviderError(error) && error.retryable).toBe(true);
  });

  it("searches multi-word keywords as phrases and strips operators", () => {
    expect(toAlgoliaQuery("crm")).toBe("crm");
    expect(toAlgoliaQuery(' alternative  to "x" ')).toBe('"alternative to x"');
    expect(toAlgoliaQuery("-hiring")).toBe("hiring");
  });

  it("requires keywords", async () => {
    const provider = createHackerNewsProvider({ fetch: fakeFetch({}) });
    await expect(provider.searchPosts({ keywords: [] })).rejects.toMatchObject({
      kind: "invalid_request",
      retryable: false,
    });
  });
});

describe("mock provider", () => {
  it("labels every post and is deterministic within an hour", async () => {
    const now = () => new Date("2026-12-04T10:20:00Z");
    const provider = createMockProvider({ now });
    const first = await provider.searchPosts({ keywords: ["crm"] });
    const second = await provider.searchPosts({ keywords: ["crm"] });
    expect(first.posts).toHaveLength(3);
    for (const post of first.posts) {
      expect(post.content.startsWith(MOCK_LABEL)).toBe(true);
      expect(post.title?.startsWith(MOCK_LABEL)).toBe(true);
      expect(post.sourceUrl).toMatch(/^https:\/\/example\.com\/leadgrep-mock\//);
      expect(post.metadata).toEqual({ mock: true });
    }
    expect(second.posts.map((p) => p.externalId)).toEqual(first.posts.map((p) => p.externalId));
    expect(provider.displayName).toMatch(/development only/);
  });
});

describe("built-in registry", () => {
  it("registers the built-in sources, and the mock only when enabled", () => {
    expect(
      createBuiltinProviderRegistry()
        .list()
        .map((p) => p.id),
    ).toEqual([
      "hackernews",
      "linkedin",
      "reddit",
      "x",
      "threads",
      "bluesky",
      "quora",
      "stackoverflow",
    ]);
    expect(
      createBuiltinProviderRegistry({ enableMock: true })
        .list()
        .map((p) => p.id),
    ).toEqual([
      "hackernews",
      "linkedin",
      "reddit",
      "x",
      "threads",
      "bluesky",
      "quora",
      "stackoverflow",
      "mock",
    ]);
  });
});
