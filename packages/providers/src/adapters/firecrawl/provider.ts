import { sanitizeUntrustedText } from "@leadgrep/security";
import type { JsonObject } from "@leadgrep/types";
import type {
  LeadGrepProvider,
  NormalizedPost,
  ProviderCredentials,
} from "../../contracts/provider";
import { isProviderError, providerErrors } from "../../errors/provider-errors";
import { createServiceHttp, defaultSleep } from "../../http/service-http";
import {
  explainFirecrawlStatus,
  remainingCredits,
  scrapePage,
  searchWeb,
  timeFilterFor,
  toWebQuery,
  type ScrapedPage,
} from "./api";
import { createRobotsChecker } from "./robots";
import { isOnDomain, pageKey, resolveResultUrl, siteOf } from "./urls";

const PROVIDER_ID = "firecrawl";

/**
 * Cost per run: 5 keywords × 10 results (2 credits each search, 10 at most) plus, when pages are
 * read, up to 10 new pages (1 credit each): 20 credits at most. Pages seen by earlier runs are
 * neither read nor returned again.
 */
const MAX_QUERIES_PER_RUN = 5;
const RESULTS_PER_QUERY = 10;
const MAX_PAGES_READ_PER_RUN = 10;
/** Firecrawl's free plan allows 2 pages at once. */
const READ_CONCURRENCY = 2;
const MAX_CONTENT_LENGTH = 6_000;
/** Pages remembered in the monitor's cursor so later runs skip them. */
const SEEN_PAGES_KEPT = 400;
const SEEN_KEY_LENGTH = 16;
/**
 * Monitoring runs keep pages dated up to this long before `since`: search engines index pages
 * late, so a page found today may be dated yesterday.
 */
const INDEXING_GRACE_MS = 3 * 24 * 3_600_000;

/**
 * Sites not searched unless a monitor lists them: social networks Firecrawl cannot read (or
 * charges extra for) and that LeadGrep searches through their own sources.
 */
export const FIRECRAWL_EXCLUDED_DOMAINS = [
  "reddit.com",
  "linkedin.com",
  "x.com",
  "twitter.com",
  "facebook.com",
  "instagram.com",
  "tiktok.com",
  "youtube.com",
];

export const FIRECRAWL_CONTENT_MODES = ["pages", "snippets"] as const;
export type FirecrawlContentMode = (typeof FIRECRAWL_CONTENT_MODES)[number];

/** Why a page's text is its search snippet rather than the page itself. */
type SnippetReason =
  "robots_disallowed" | "robots_unreachable" | "read_failed" | "over_page_limit" | "snippets_only";

export interface FirecrawlProviderOptions {
  /** Injectable for tests; also used for robots.txt and Google redirect links. */
  fetch?: typeof fetch;
  timeoutMs?: number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  now?: () => Date;
}

interface Candidate {
  url: URL;
  key: string;
  site: string;
  query: string;
  title?: string;
  description?: string;
}

const SEEN_PREFIX = "seen1:";

/** The page keys remembered in a cursor (`seen1:<key>.<key>…`). */
export function decodeSeenPages(cursor: string | undefined): string[] {
  if (!cursor?.startsWith(SEEN_PREFIX)) return [];
  return cursor
    .slice(SEEN_PREFIX.length)
    .split(".")
    .filter((key) => /^[0-9a-f]{16}$/.test(key));
}

export function encodeSeenPages(keys: string[]): string {
  return `${SEEN_PREFIX}${keys.slice(0, SEEN_PAGES_KEPT).join(".")}`;
}

/** Normalizes a monitor's websites to bare hostnames: `https://www.Example.com/x` → `example.com`. */
export function toSearchDomains(domains: string[] | undefined): string[] {
  const result = new Set<string>();
  for (const raw of domains ?? []) {
    const domain = raw
      .trim()
      .toLowerCase()
      .replace(/^[a-z]+:\/\//, "")
      .replace(/[/?#:].*$/, "")
      .replace(/^www\./, "");
    if (/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) result.add(domain);
  }
  return [...result];
}

function clean(value: unknown, maxLength: number): string {
  return typeof value === "string" && value.trim()
    ? sanitizeUntrustedText(value.trim(), { maxLength })
    : "";
}

function firstString(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.find((item): item is string => typeof item === "string");
  return undefined;
}

/** Page markdown as readable text: links keep their words, images and link targets are dropped. */
export function markdownToText(markdown: string): string {
  return markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\((?:[^()]|\([^)]*\))*\)/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const DATE_META_KEYS = [
  "article:published_time",
  "publishedTime",
  "og:published_time",
  "datePublished",
  "date",
  "dc.date",
  "DC.date.issued",
  "parsely-pub-date",
  "sailthru.date",
];

/** The page's own publish date from its meta tags, when plausible. */
export function pagePublishedAt(metadata: Record<string, unknown>, now: Date): Date | undefined {
  for (const key of DATE_META_KEYS) {
    const value = firstString(metadata[key]);
    if (!value) continue;
    const date = new Date(value);
    const time = date.getTime();
    if (
      !Number.isNaN(time) &&
      time > Date.UTC(1995, 0, 1) &&
      time <= now.getTime() + 24 * 3_600_000
    ) {
      return date;
    }
  }
  return undefined;
}

function pageAuthor(metadata: Record<string, unknown>): string | undefined {
  const author = clean(firstString(metadata.author ?? metadata["article:author"]), 120);
  return author && !/^https?:\/\//i.test(author) ? author : undefined;
}

/** A search result (and its page, when read) as a LeadGrep post; `null` when it has no text. */
export function webPageToPost(
  candidate: Candidate,
  page: ScrapedPage | undefined,
  snippetReason: SnippetReason | undefined,
  now: Date,
): NormalizedPost | null {
  const pageText = page ? clean(markdownToText(page.markdown), MAX_CONTENT_LENGTH) : "";
  const snippet = clean(candidate.description, 1_000);
  const content = pageText || snippet;
  if (!content) return null;

  const meta = page?.metadata ?? {};
  const metadata: JsonObject = {
    type: "web_page",
    via: "Firecrawl",
    domain: candidate.site,
    content: pageText ? "page" : "snippet",
    searchQuery: candidate.query,
  };
  if (!pageText) metadata.snippetReason = snippetReason ?? "read_failed";
  const siteName = clean(firstString(meta["og:site_name"] ?? meta.ogSiteName), 120);
  if (siteName) metadata.siteName = siteName;
  const language = clean(firstString(meta.language), 20);
  if (language) metadata.language = language;

  return {
    provider: PROVIDER_ID,
    externalId: candidate.key,
    sourceUrl: candidate.url.href,
    title: clean(candidate.title ?? firstString(meta.title), 300) || undefined,
    content,
    authorName: page ? pageAuthor(meta) : undefined,
    publishedAt: page ? pagePublishedAt(meta, now) : undefined,
    metadata,
  };
}

async function forEachConcurrently<T>(
  items: T[],
  concurrency: number,
  task: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await task(items[next++]!);
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
}

/** The error ends the run: retrying the other searches or pages cannot help. */
function isFatal(error: unknown): boolean {
  return (
    isProviderError(error) &&
    (error.kind === "authentication" || (error.kind === "invalid_request" && error.status === 402))
  );
}

/**
 * The open web through Firecrawl: one web search per keyword (past day, week or month, or a
 * backfill's date range), optionally limited to the monitor's websites; then the new results'
 * pages are read (when robots.txt allows) for the full text. Pages seen by earlier runs of the
 * monitor are skipped, so monitoring pays only for new pages.
 */
export function createFirecrawlProvider(options: FirecrawlProviderOptions = {}): LeadGrepProvider {
  const sleep = options.sleep ?? defaultSleep;
  const now = options.now ?? (() => new Date());

  function resolve(credentials: ProviderCredentials | undefined) {
    const apiKey = credentials?.apiKey?.trim();
    if (!apiKey) {
      throw providerErrors.notConfigured(PROVIDER_ID, "Add a Firecrawl API key to search the web");
    }
    const mode = credentials?.configuration?.content ?? "pages";
    const content: FirecrawlContentMode = mode === "snippets" ? "snippets" : "pages";
    return { apiKey, content };
  }

  function httpFor(apiKey: string, signal: AbortSignal | undefined, maxAttempts: number) {
    return createServiceHttp({
      providerId: PROVIDER_ID,
      headers: { authorization: `Bearer ${apiKey}` },
      retryDelayMs: 3_000,
      explainStatus: explainFirecrawlStatus,
      maxAttempts,
      fetch: options.fetch,
      timeoutMs: options.timeoutMs ?? 60_000,
      sleep,
      signal,
    });
  }

  return {
    id: PROVIDER_ID,
    displayName: "Open web",
    capabilities: { search: true, pagination: false, incrementalSync: true },
    requiresCredentials: true,
    metadata: {
      description:
        "Forums, communities, Q&A sites and blogs found with Firecrawl's web search; new pages are read in full.",
      availability: "beta",
      homepageUrl: "https://www.firecrawl.dev",
      docsUrl: "https://github.com/Leadgrep/leadgrep/blob/main/packages/providers/README.md",
      credentialFields: [
        { key: "apiKey", label: "API key", description: "Your Firecrawl API key (fc-…)." },
      ],
      configFields: [
        {
          key: "content",
          label: "Page content",
          required: true,
          description: "Read new pages in full, or keep only the search snippets (cheaper).",
          defaultValue: "pages",
          options: [
            { value: "pages", label: "Read up to 10 new pages per run (1 credit each)" },
            { value: "snippets", label: "Search snippets only" },
          ],
        },
      ],
      setupInstructions: [
        "Create a key at firecrawl.dev (free plan: 1,000 credits a month).",
        "Paste the key and save; or set FIRECRAWL_API_KEY on the server for every workspace.",
        "Optionally list websites on a monitor (e.g. indiehackers.com) to search only those.",
      ],
      notes: [
        "Each run searches up to 5 keywords (2 credits per 10 results) and reads up to 10 new pages (1 credit each): 20 credits at most.",
        "Pages already seen by a monitor are not read again. Use a slow schedule (daily) on the free plan.",
        "Without websites on the monitor, social networks with their own LeadGrep source (Reddit, LinkedIn, X, …) and YouTube are left out.",
        "Pages are read only when the site's robots.txt allows it, without stealth proxies; otherwise the search snippet is kept.",
        "Web pages rarely state who wrote them or when: leads may have no author and show when they were found.",
      ],
    },

    async validateCredentials(credentials) {
      const { apiKey } = resolve(credentials);
      try {
        await remainingCredits(httpFor(apiKey, undefined, 2));
        return { valid: true };
      } catch (error) {
        if (isProviderError(error) && error.kind === "authentication") {
          return { valid: false, message: error.message };
        }
        throw error;
      }
    },

    async searchPosts(request) {
      const { apiKey, content } = resolve(request.credentials);
      const queries = [
        ...new Set(
          request.keywords
            .map((keyword) => toWebQuery(keyword, request.excludedKeywords))
            .filter(Boolean),
        ),
      ].slice(0, MAX_QUERIES_PER_RUN);
      if (queries.length === 0) {
        throw providerErrors.invalidRequest(
          PROVIDER_ID,
          "Add at least one keyword to search the web",
        );
      }
      const requested = toSearchDomains(request.domains);
      const domains = requested.filter(
        (domain) => !FIRECRAWL_EXCLUDED_DOMAINS.some((blocked) => isOnDomain(domain, blocked)),
      );
      if (requested.length > 0 && domains.length === 0) {
        throw providerErrors.invalidRequest(
          PROVIDER_ID,
          "The monitor's websites are social networks the open web source does not read. Use their own sources.",
        );
      }

      const limit = Math.min(Math.max(request.limit ?? 50, 1), 500);
      const clock = now();
      const backfill = request.mode === "backfill";
      const tbs = timeFilterFor(request.since, clock, backfill);
      const http = httpFor(apiKey, request.signal, 3);
      const seen = new Set(decodeSeenPages(request.cursor));
      const allowedSite = (site: string) =>
        domains.length > 0
          ? domains.some((domain) => isOnDomain(site, domain))
          : !FIRECRAWL_EXCLUDED_DOMAINS.some((domain) => isOnDomain(site, domain));

      // 1. Search (2 credits per query). A failed search skips its keyword, so a retried run
      // does not pay again for the searches that worked; the run fails only if all fail.
      const candidates: Candidate[] = [];
      const keys = new Set<string>();
      let searched = 0;
      let firstError: unknown;
      const google = { challenged: false };
      for (const query of queries) {
        if (candidates.length >= limit) break;
        let results;
        try {
          results = await searchWeb(http, {
            query,
            limit: RESULTS_PER_QUERY,
            tbs,
            ...(domains.length > 0
              ? { includeDomains: domains }
              : { excludeDomains: FIRECRAWL_EXCLUDED_DOMAINS }),
          });
          searched += 1;
        } catch (error) {
          if (isFatal(error)) throw error;
          firstError ??= error;
          continue;
        }
        for (const result of results) {
          const url = await resolveResultUrl(result.url, {
            fetch: options.fetch,
            signal: request.signal,
            google,
          });
          if (!url) continue;
          const site = siteOf(url);
          const key = pageKey(url);
          if (!allowedSite(site) || keys.has(key) || seen.has(key.slice(0, SEEN_KEY_LENGTH))) {
            continue;
          }
          keys.add(key);
          candidates.push({
            url,
            key,
            site,
            query,
            title: result.title,
            description: result.description,
          });
        }
      }
      if (searched === 0 && firstError) throw firstError;

      // 2. Read the new pages robots.txt allows (1 credit each), a few at a time.
      const pages = new Map<string, ScrapedPage>();
      const reasons = new Map<string, SnippetReason>();
      const toRead = content === "pages" ? candidates.slice(0, MAX_PAGES_READ_PER_RUN) : [];
      for (const candidate of candidates.slice(toRead.length)) {
        reasons.set(candidate.key, content === "pages" ? "over_page_limit" : "snippets_only");
      }
      const robots = createRobotsChecker({ fetch: options.fetch, signal: request.signal });
      const readHttp = httpFor(apiKey, request.signal, 2);
      let outOfCredits = false;
      await forEachConcurrently(toRead, READ_CONCURRENCY, async (candidate) => {
        const verdict = await robots(candidate.url);
        if (verdict !== "allowed") {
          reasons.set(
            candidate.key,
            verdict === "disallowed" ? "robots_disallowed" : "robots_unreachable",
          );
          return;
        }
        if (outOfCredits) {
          reasons.set(candidate.key, "read_failed");
          return;
        }
        try {
          const page = await scrapePage(readHttp, candidate.url.href);
          const status = Number(page.metadata.statusCode ?? 200);
          if (status >= 400 || !page.markdown.trim()) reasons.set(candidate.key, "read_failed");
          else pages.set(candidate.key, page);
        } catch (error) {
          if (isProviderError(error) && error.kind === "authentication") throw error;
          if (isProviderError(error) && error.status === 402) outOfCredits = true;
          reasons.set(candidate.key, "read_failed");
        }
      });

      // 3. Posts. Pages dated well before the window (old pages search engines re-dated) are
      // dropped; every result is remembered so later runs skip it.
      const oldest = request.since
        ? request.since.getTime() - (backfill ? 0 : INDEXING_GRACE_MS)
        : -Infinity;
      const posts: NormalizedPost[] = [];
      for (const candidate of candidates) {
        const post = webPageToPost(
          candidate,
          pages.get(candidate.key),
          reasons.get(candidate.key),
          clock,
        );
        if (!post) continue;
        if (post.publishedAt && post.publishedAt.getTime() < oldest) continue;
        posts.push(post);
      }

      const seenNow = [
        ...candidates.map((candidate) => candidate.key.slice(0, SEEN_KEY_LENGTH)),
        ...seen,
      ];
      return {
        posts: posts.slice(0, limit),
        nextCursor: encodeSeenPages([...new Set(seenNow)]),
        // Web pages have no reliable publish times: the search time is the watermark.
        latestPublishedAt: clock,
      };
    },
  };
}
