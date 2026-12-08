import { describe, expect, it, vi } from "vitest";
import { ProviderError } from "../../errors/provider-errors";
import { createServerProviderCredentials } from "../../registry/server-credentials";
import { timeFilterFor, toWebQuery } from "./api";
import {
  createFirecrawlProvider,
  decodeSeenPages,
  markdownToText,
  pagePublishedAt,
  toSearchDomains,
} from "./provider";
import { createRobotsChecker, isAllowedByRobots, parseRobots } from "./robots";
import { normalizeWebUrl, resolveResultUrl } from "./urls";

const KEY = "fc-test-SECRET";
const NOW = new Date("2026-12-08T12:00:00Z");
const noSleep = vi.fn(async (_ms: number) => undefined);
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

type Result = { url: string; title?: string; description?: string };
type Page = { markdown?: string; metadata?: Record<string, unknown>; status?: number };

/** A fake network: Firecrawl's API, sites' robots.txt and Google's redirect links. */
function fakeWeb(setup: {
  search?: (body: Record<string, unknown>) => Result[] | Response;
  pages?: Record<string, Page>;
  robots?: Record<string, string | number>;
  redirects?: Record<string, string>;
  credits?: Response;
}) {
  const searches: Record<string, unknown>[] = [];
  const scrapes: string[] = [];
  const robotsFetched: string[] = [];
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const fetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({ url: url.href, headers: (init?.headers ?? {}) as Record<string, string> });
    if (url.href === "https://api.firecrawl.dev/v2/search") {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      searches.push(body);
      const results = setup.search?.(body) ?? [];
      if (results instanceof Response) return results;
      return json({ success: true, data: { web: results }, creditsUsed: 2, id: "s1" });
    }
    if (url.href === "https://api.firecrawl.dev/v2/scrape") {
      const { url: page } = JSON.parse(String(init?.body)) as { url: string };
      scrapes.push(page);
      const found = setup.pages?.[page];
      if (!found) return json({ success: false, error: "We do not support this site" }, 403);
      if (found.status && found.status >= 400) return json({ success: false }, found.status);
      return json({
        success: true,
        data: {
          markdown: found.markdown ?? "",
          metadata: { statusCode: 200, url: page, sourceURL: page, ...found.metadata },
        },
      });
    }
    if (url.href === "https://api.firecrawl.dev/v2/team/credit-usage") {
      return (
        setup.credits ?? json({ success: true, data: { remainingCredits: 990, planCredits: 1000 } })
      );
    }
    if (url.pathname === "/robots.txt") {
      robotsFetched.push(url.host);
      const robots = setup.robots?.[url.host] ?? 404;
      return typeof robots === "number"
        ? new Response("", { status: robots })
        : new Response(robots, { status: 200 });
    }
    if (url.hostname === "www.google.com" && url.pathname === "/goto") {
      const location = setup.redirects?.[url.searchParams.get("url") ?? ""];
      return location
        ? new Response(null, { status: 302, headers: { location } })
        : new Response("", { status: 404 });
    }
    throw new Error(`unexpected request ${url.href}`);
  });
  return { fetch, searches, scrapes, robotsFetched, calls };
}

function provider(web: ReturnType<typeof fakeWeb>) {
  return createFirecrawlProvider({
    fetch: web.fetch as unknown as typeof fetch,
    sleep: noSleep,
    now: () => NOW,
  });
}

const since = new Date(NOW.getTime() - 20 * 3_600_000);
const credentials = { apiKey: KEY };

describe("web search query and time filter", () => {
  it("searches each keyword as an exact phrase minus excluded words, without operators", () => {
    expect(toWebQuery("CRM alternative")).toBe('"CRM alternative"');
    expect(toWebQuery("need a crm", ["jobs", "free trial", "x"])).toBe(
      '"need a crm" -jobs -"free trial"',
    );
    expect(toWebQuery('site:evil.com "crm" (-spam)')).toBe('"evil.com crm spam"');
    expect(toWebQuery(" ab ")).toBe("");
  });

  it("uses the narrowest window of at least a day, and a date range for backfills", () => {
    const ago = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);
    expect(timeFilterFor(ago(1), NOW, false)).toBe("qdr:d");
    expect(timeFilterFor(ago(72), NOW, false)).toBe("qdr:w");
    expect(timeFilterFor(ago(24 * 20), NOW, false)).toBe("qdr:m");
    expect(timeFilterFor(ago(24 * 60), NOW, false)).toBe("cdr:1,cd_min:10/9/2026,cd_max:12/8/2026");
    expect(timeFilterFor(ago(24 * 30), NOW, true)).toBe("cdr:1,cd_min:11/8/2026,cd_max:12/8/2026");
    expect(timeFilterFor(undefined, NOW, false)).toBe("qdr:w");
  });

  it("normalizes a monitor's websites to hostnames", () => {
    expect(
      toSearchDomains(["https://www.IndieHackers.com/forum", "quora.com", "bad", "quora.com"]),
    ).toEqual(["indiehackers.com", "quora.com"]);
  });
});

describe("web URLs", () => {
  it("drops tracking parameters, fragments and trailing slashes", () => {
    expect(
      normalizeWebUrl("https://Example.com/a/b/?utm_source=x&id=3&srsltid=abc#top")?.href,
    ).toBe("https://example.com/a/b?id=3");
    expect(normalizeWebUrl("https://example.com/?utm_medium=y")?.href).toBe("https://example.com/");
  });

  it("rejects non-public and non-http URLs", () => {
    for (const url of [
      "http://localhost:3000/x",
      "http://127.0.0.1/",
      "http://[::1]/",
      "http://intranet.internal/",
      "ftp://example.com/",
      "https://user:pw@example.com/",
      "not a url",
    ]) {
      expect(normalizeWebUrl(url)).toBeNull();
    }
  });

  it("resolves Google redirect links without following them", async () => {
    const web = fakeWeb({ redirects: { abc: "https://forum.example.com/t/1?utm_source=g" } });
    const fetch = web.fetch as unknown as typeof globalThis.fetch;
    expect(
      (await resolveResultUrl("https://www.google.com/goto?url=abc&gsessionid=z", { fetch }))?.href,
    ).toBe("https://forum.example.com/t/1");
    expect(await resolveResultUrl("https://www.google.com/goto?url=gone", { fetch })).toBeNull();
    expect(
      (await resolveResultUrl("https://www.google.com/url?q=https://b.example.org/p", { fetch }))
        ?.href,
    ).toBe("https://b.example.org/p");
    expect(await resolveResultUrl("https://www.google.com/search?q=x", { fetch })).toBeNull();
    expect(web.fetch).toHaveBeenCalledTimes(2);
    expect(web.fetch.mock.calls[0]![1]).toMatchObject({ redirect: "manual" });
  });

  it("stops asking Google once it answers with a bot check", async () => {
    const fetch = vi.fn(async () => new Response("<html>Verifying your request</html>"));
    const google = { challenged: false };
    const options = { fetch: fetch as unknown as typeof globalThis.fetch, google };
    expect(await resolveResultUrl("https://www.google.com/goto?url=a", options)).toBeNull();
    expect(google.challenged).toBe(true);
    expect(await resolveResultUrl("https://www.google.com/goto?url=b", options)).toBeNull();
    expect((await resolveResultUrl("https://forum.example.com/t", options))?.href).toBe(
      "https://forum.example.com/t",
    );
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("robots.txt", () => {
  const robots = parseRobots(`
# comment
User-agent: *
Disallow: /private
Allow: /private/public
Disallow: /*.pdf$
Disallow:

User-agent: BadBot
Disallow: /
`);
  const allowed = (path: string) => isAllowedByRobots(robots, new URL(`https://e.com${path}`));

  it("applies the longest matching rule of the * group", () => {
    expect(allowed("/blog/post")).toBe(true);
    expect(allowed("/private/x")).toBe(false);
    expect(allowed("/private/public/x")).toBe(true);
    expect(allowed("/files/a.pdf")).toBe(false);
    expect(allowed("/files/a.pdf?x=1")).toBe(true);
    expect(allowed("/robots.txt")).toBe(true);
  });

  it("prefers groups naming Firecrawl", () => {
    const rules = parseRobots(
      "User-agent: *\nDisallow:\n\nUser-agent: FirecrawlAgent\nDisallow: /",
    );
    expect(isAllowedByRobots(rules, new URL("https://e.com/a"))).toBe(false);
  });

  it("allows everything without robots.txt and nothing when it is unreachable", async () => {
    const web = fakeWeb({
      robots: { "a.com": 404, "b.com": 503, "c.com": "User-agent: *\nDisallow: /x" },
    });
    const check = createRobotsChecker({ fetch: web.fetch as unknown as typeof fetch });
    expect(await check(new URL("https://a.com/p"))).toBe("allowed");
    expect(await check(new URL("https://b.com/p"))).toBe("unreachable");
    expect(await check(new URL("https://c.com/x/1"))).toBe("disallowed");
    expect(await check(new URL("https://c.com/y"))).toBe("allowed");
    expect(web.robotsFetched).toEqual(["a.com", "b.com", "c.com"]);
  });
});

describe("page mapping", () => {
  it("keeps the words of links and drops images and link targets", () => {
    expect(
      markdownToText("Hi ![logo](https://x/l.png) see [our docs](https://x/d_(1)).\n\n\n\nBye"),
    ).toBe("Hi  see our docs.\n\nBye");
  });

  it("reads plausible publish dates from meta tags", () => {
    expect(pagePublishedAt({ "article:published_time": "2026-11-09" }, NOW)).toEqual(
      new Date("2026-11-09"),
    );
    expect(pagePublishedAt({ publishedTime: ["2026-12-01T10:00:00Z"] }, NOW)).toEqual(
      new Date("2026-12-01T10:00:00Z"),
    );
    expect(pagePublishedAt({ date: "2031-01-01" }, NOW)).toBeUndefined();
    expect(pagePublishedAt({ date: "someday" }, NOW)).toBeUndefined();
  });
});

describe("Firecrawl provider", () => {
  const results: Result[] = [
    {
      url: "https://forum.example.com/t/which-crm?utm_source=google",
      title: "Which CRM for a small agency?",
      description: "We need a CRM for 5 people…",
    },
    { url: "https://www.google.com/goto?url=enc1&gsessionid=z", title: "Help choosing a CRM" },
    { url: "https://www.reddit.com/r/CRM/comments/1/x", title: "Reddit thread", description: "r" },
    {
      url: "https://blocked.example.net/q/1",
      title: "Blocked by robots",
      description: "Any CRM recommendations?",
    },
    {
      url: "https://unsupported.example.org/a",
      title: "Unsupported",
      description: "Looking for a CRM",
    },
  ];
  const pages: Record<string, Page> = {
    "https://forum.example.com/t/which-crm": {
      markdown: "We need a [CRM](https://x.com/crm) for 5 people. ![img](https://i/x.png)",
      metadata: {
        "article:published_time": "2026-12-08T08:00:00Z",
        author: "Dana",
        "og:site_name": "Example Forum",
        language: "en",
      },
    },
    "https://help.example.io/q/42": { markdown: "Help choosing a CRM, budget $50/month." },
  };
  const setup = {
    search: () => results,
    pages,
    redirects: { enc1: "https://help.example.io/q/42/" },
    robots: { "blocked.example.net": "User-agent: *\nDisallow: /q/" },
  };

  it("searches, reads allowed new pages and falls back to snippets", async () => {
    const web = fakeWeb(setup);
    const result = await provider(web).searchPosts({
      keywords: ["need a crm", "crm recommendations"],
      excludedKeywords: ["jobs"],
      since,
      credentials,
    });

    expect(web.searches).toEqual([
      {
        query: '"need a crm" -jobs',
        limit: 10,
        sources: ["web"],
        tbs: "qdr:d",
        ignoreInvalidURLs: true,
        timeout: 30_000,
        excludeDomains: expect.arrayContaining(["reddit.com", "linkedin.com", "x.com"]),
      },
      expect.objectContaining({ query: '"crm recommendations" -jobs' }),
    ]);
    // The second search returns the same pages: nothing is read twice.
    expect(web.scrapes.sort()).toEqual([
      "https://forum.example.com/t/which-crm",
      "https://help.example.io/q/42",
      "https://unsupported.example.org/a",
    ]);
    const auth = web.calls.find((call) => call.url.endsWith("/v2/search"))!.headers;
    expect(auth.authorization).toBe(`Bearer ${KEY}`);
    // Robots.txt and redirect checks never carry the key.
    for (const call of web.calls.filter((c) => !c.url.startsWith("https://api.firecrawl.dev"))) {
      expect(JSON.stringify(call.headers)).not.toContain(KEY);
    }

    expect(result.posts.map((post) => post.sourceUrl)).toEqual([
      "https://forum.example.com/t/which-crm",
      "https://help.example.io/q/42",
      "https://blocked.example.net/q/1",
      "https://unsupported.example.org/a",
    ]);
    const [forum, help, blocked, unsupported] = result.posts;
    expect(forum).toMatchObject({
      provider: "firecrawl",
      externalId: expect.stringMatching(/^[0-9a-f]{32}$/),
      title: "Which CRM for a small agency?",
      content: "We need a CRM for 5 people.",
      authorName: "Dana",
      publishedAt: new Date("2026-12-08T08:00:00Z"),
      metadata: {
        type: "web_page",
        via: "Firecrawl",
        domain: "forum.example.com",
        content: "page",
        siteName: "Example Forum",
        language: "en",
        searchQuery: '"need a crm" -jobs',
      },
    });
    expect(help).toMatchObject({ content: "Help choosing a CRM, budget $50/month." });
    expect(help!.publishedAt).toBeUndefined();
    expect(blocked).toMatchObject({
      content: "Any CRM recommendations?",
      metadata: { content: "snippet", snippetReason: "robots_disallowed" },
    });
    expect(unsupported!.metadata).toMatchObject({ snippetReason: "read_failed" });
    expect(result.latestPublishedAt).toEqual(NOW);
    expect(decodeSeenPages(result.nextCursor)).toHaveLength(4);
  });

  it("skips pages an earlier run saw", async () => {
    const first = await provider(fakeWeb(setup)).searchPosts({
      keywords: ["need a crm"],
      since,
      credentials,
    });
    const web = fakeWeb(setup);
    const second = await provider(web).searchPosts({
      keywords: ["need a crm"],
      since,
      cursor: first.nextCursor,
      credentials,
    });
    expect(second.posts).toEqual([]);
    expect(web.scrapes).toEqual([]);
    expect(decodeSeenPages(second.nextCursor)).toEqual(decodeSeenPages(first.nextCursor));
  });

  it("searches only the monitor's websites", async () => {
    const web = fakeWeb(setup);
    const result = await provider(web).searchPosts({
      keywords: ["need a crm"],
      domains: ["https://www.forum.example.com/", "reddit.com"],
      since,
      credentials,
    });
    expect(web.searches[0]).toMatchObject({ includeDomains: ["forum.example.com"] });
    expect(web.searches[0]).not.toHaveProperty("excludeDomains");
    expect(result.posts.map((post) => post.metadata?.domain)).toEqual(["forum.example.com"]);

    await expect(
      provider(fakeWeb(setup)).searchPosts({
        keywords: ["crm"],
        domains: ["linkedin.com", "www.reddit.com"],
        credentials,
      }),
    ).rejects.toMatchObject({ kind: "invalid_request" });
  });

  it("keeps snippets only when configured to", async () => {
    const web = fakeWeb(setup);
    const result = await provider(web).searchPosts({
      keywords: ["need a crm"],
      since,
      credentials: { apiKey: KEY, configuration: { content: "snippets" } },
    });
    expect(web.scrapes).toEqual([]);
    expect(web.robotsFetched).toEqual([]);
    expect(result.posts).toHaveLength(3); // the redirect result has no snippet
    expect(result.posts[0]!.metadata).toMatchObject({ snippetReason: "snippets_only" });
  });

  it("reads at most 10 pages per run", async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({
      url: `https://site${i}.example.com/p`,
      title: `Post ${i}`,
      description: "Need a CRM",
    }));
    const web = fakeWeb({ search: () => many });
    const result = await provider(web).searchPosts({ keywords: ["need a crm"], credentials });
    expect(web.scrapes).toHaveLength(10);
    expect(result.posts).toHaveLength(12);
    expect(result.posts.at(-1)!.metadata).toMatchObject({ snippetReason: "over_page_limit" });
  });

  it("drops pages dated well before the window", async () => {
    const web = fakeWeb({
      search: () => [{ url: "https://old.example.com/a", description: "Need a CRM" }],
      pages: {
        "https://old.example.com/a": {
          markdown: "Need a CRM",
          metadata: { publishedTime: "2019-05-01" },
        },
      },
    });
    const result = await provider(web).searchPosts({
      keywords: ["need a crm"],
      since,
      credentials,
    });
    expect(result.posts).toEqual([]);
    expect(decodeSeenPages(result.nextCursor)).toHaveLength(1);
  });

  it("backfills over a date range", async () => {
    const web = fakeWeb(setup);
    await provider(web).searchPosts({
      keywords: ["need a crm"],
      since: new Date(NOW.getTime() - 30 * 24 * 3_600_000),
      mode: "backfill",
      credentials,
    });
    expect(web.searches[0]).toMatchObject({ tbs: "cdr:1,cd_min:11/8/2026,cd_max:12/8/2026" });
  });

  it("keeps the other keywords' results when one search fails", async () => {
    const web = fakeWeb({
      search: (body) =>
        String(body.query).includes("broken")
          ? json({ success: false }, 500)
          : [{ url: "https://ok.example.com/a", description: "Need a CRM" }],
      pages: { "https://ok.example.com/a": { markdown: "Need a CRM" } },
    });
    const result = await provider(web).searchPosts({
      keywords: ["broken query", "need a crm"],
      credentials,
    });
    expect(web.searches).toHaveLength(4); // 3 attempts, then the next keyword
    expect(result.posts).toHaveLength(1);
  });

  it("fails when every search fails, and at once on a bad key or no credits", async () => {
    const failing = (status: number) =>
      provider(fakeWeb({ search: () => json({ success: false }, status) })).searchPosts({
        keywords: ["need a crm", "crm recommendations"],
        credentials,
      });
    await expect(failing(503)).rejects.toMatchObject({ kind: "unavailable", retryable: true });
    await expect(failing(401)).rejects.toMatchObject({ kind: "authentication" });
    const noCredits = fakeWeb({ search: () => json({ success: false }, 402) });
    await expect(
      provider(noCredits).searchPosts({ keywords: ["a crm", "b crm"], credentials }),
    ).rejects.toMatchObject({ kind: "invalid_request", status: 402, retryable: false });
    expect(noCredits.searches).toHaveLength(1);
  });

  it("does not retry an unexpected response", async () => {
    const web = fakeWeb({ search: () => json({ success: true, data: "??" }) });
    const error = await provider(web)
      .searchPosts({ keywords: ["need a crm"], credentials })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({ retryable: false });
  });

  it("requires a key and keywords", async () => {
    const web = fakeWeb(setup);
    await expect(provider(web).searchPosts({ keywords: ["crm"] })).rejects.toMatchObject({
      kind: "not_configured",
    });
    await expect(
      provider(web).searchPosts({ keywords: ["ab"], credentials }),
    ).rejects.toMatchObject({ kind: "invalid_request" });
    expect(web.fetch).not.toHaveBeenCalled();
  });

  it("checks the key with the free credit balance", async () => {
    expect(await provider(fakeWeb({})).validateCredentials(credentials)).toEqual({ valid: true });
    expect(
      await provider(fakeWeb({ credits: json({ success: false }, 401) })).validateCredentials(
        credentials,
      ),
    ).toMatchObject({ valid: false, message: "Firecrawl rejected the API key." });
  });

  it("uses the server's FIRECRAWL_API_KEY", () => {
    const resolve = createServerProviderCredentials({ FIRECRAWL_API_KEY: " fc-env " });
    expect(resolve("firecrawl")).toEqual({
      apiKey: "fc-env",
      configuration: { content: "pages" },
    });
  });
});
