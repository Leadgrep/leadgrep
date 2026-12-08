import { sanitizeUntrustedText } from "@leadgrep/security";
import type { JsonObject } from "@leadgrep/types";
import type {
  LeadGrepProvider,
  NormalizedPost,
  ProviderCredentials,
  ProviderId,
} from "../contracts/provider";
import { isProviderError, providerErrors } from "../errors/provider-errors";
import { defaultSleep } from "../http/service-http";
import {
  checkSocialCrawlKey,
  SOCIALCRAWL_ACCOUNT_ID,
  SOCIALCRAWL_API_BASE,
  SOCIALCRAWL_NAME,
  socialCrawlHttp,
  unexpectedSocialCrawlResponse,
} from "./client";
import { mapUnifiedPost, parseUnifiedPage, type UnifiedPost } from "./unified";

const MAX_CONTENT_LENGTH = 20_000;

/** What one search call asks for. */
export interface SocialCrawlSearchCall {
  query: string;
  /** Only posts published at or after this instant (absent: the source's default window). */
  since?: Date;
  now: Date;
  backfill: boolean;
  cursor?: string;
  /** Only posts published before this instant (`until` paging). */
  until?: Date;
}

/**
 * One platform searched through SocialCrawl. Adding a platform means describing its endpoint
 * (from SocialCrawl's docs, `/llms-<platform>.txt`) and how its posts become LeadGrep posts.
 */
export interface SocialCrawlSource {
  id: ProviderId;
  displayName: string;
  description: string;
  homepageUrl: string;
  /** Endpoint below `/v1`, e.g. `/threads/search`. */
  path: string;
  /** Post ids this platform uses; other rows are dropped. */
  idPattern: RegExp;
  /** A keyword as this platform's search query; "" skips it. */
  toQuery(keyword: string): string;
  /** Query parameters for one call (besides `query`). */
  params(call: SocialCrawlSearchCall): Record<string, string | undefined>;
  /**
   * How to read further: `cursor` (SocialCrawl's `next_cursor`), `until` (older posts by date,
   * for platforms without a cursor) or `none` (one call per keyword).
   */
  paging: "cursor" | "until" | "none";
  /** Calls per keyword on a regular run and on a backfill. */
  maxPages: number;
  backfillPages: number;
  maxKeywords: number;
  /** One line on cost, shown on the provider settings page. */
  cost: string;
  notes: string[];
  /** The LeadGrep post for one SocialCrawl post; `null` to skip it. */
  toPost(post: UnifiedPost): NormalizedPost | null;
}

export function cleanText(text: string | undefined, maxLength = MAX_CONTENT_LENGTH): string {
  return text ? sanitizeUntrustedText(text.trim(), { maxLength }) : "";
}

/** Metadata every SocialCrawl source records: the service and the post's engagement. */
export function baseMetadata(post: UnifiedPost, type: string): JsonObject {
  const metadata: JsonObject = { type, via: SOCIALCRAWL_NAME };
  if (post.likes != null) metadata.likes = post.likes;
  if (post.comments != null) metadata.numComments = post.comments;
  if (post.shares != null) metadata.shares = post.shares;
  if (post.views != null) metadata.views = post.views;
  return metadata;
}

/** A plain search phrase: no quotes, parentheses or leading `-` from user input. */
export function toPlainQuery(keyword: string): string {
  return keyword
    .replace(/["()]/g, " ")
    .replace(/(^|\s)-+/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

export interface SocialCrawlSourceOptions {
  /** Injectable for tests. */
  fetch?: typeof fetch;
  timeoutMs?: number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** Injectable clock for date filters. */
  now?: () => Date;
}

/**
 * A provider for one SocialCrawl platform. Each keyword is searched on its own, page by page up to
 * the source's cap (paid per call); results older than `since` are dropped, the rest de-duplicated
 * and returned newest first. Uses the workspace's SocialCrawl key (`credentialAccount`).
 */
export function createSocialCrawlSourceProvider(
  source: SocialCrawlSource,
  options: SocialCrawlSourceOptions = {},
): LeadGrepProvider {
  const sleep = options.sleep ?? defaultSleep;
  const now = options.now ?? (() => new Date());

  function apiKeyOf(credentials: ProviderCredentials | undefined): string {
    const apiKey = credentials?.apiKey?.trim();
    if (!apiKey) {
      throw providerErrors.notConfigured(
        source.id,
        `Add a SocialCrawl key under Providers to search ${source.displayName}`,
      );
    }
    return apiKey;
  }

  function httpFor(apiKey: string, signal?: AbortSignal) {
    return socialCrawlHttp(source.id, apiKey, {
      fetch: options.fetch,
      timeoutMs: options.timeoutMs,
      sleep,
      signal,
    });
  }

  return {
    id: source.id,
    displayName: source.displayName,
    capabilities: { search: true, pagination: source.paging !== "none", incrementalSync: true },
    requiresCredentials: true,
    credentialAccount: SOCIALCRAWL_ACCOUNT_ID,
    metadata: {
      description: source.description,
      availability: "experimental",
      homepageUrl: source.homepageUrl,
      docsUrl: "https://github.com/Leadgrep/leadgrep/blob/main/packages/providers/README.md",
      credentialFields: [
        {
          key: "apiKey",
          label: "SocialCrawl API key",
          description: "Only needed to use a different SocialCrawl key for this source.",
        },
      ],
      configFields: [],
      setupInstructions: [
        "Uses your SocialCrawl key (saved once under SocialCrawl above, or SOCIALCRAWL_API_TOKEN on the server).",
        source.cost,
      ],
      notes: [
        ...source.notes,
        "Searched through SocialCrawl, a third-party service; it may change without notice.",
      ],
    },

    async validateCredentials(credentials) {
      try {
        await checkSocialCrawlKey(httpFor(apiKeyOf(credentials)));
        return { valid: true };
      } catch (error) {
        if (isProviderError(error) && error.kind === "authentication") {
          return { valid: false, message: error.message };
        }
        throw error;
      }
    },

    async searchPosts(request) {
      const apiKey = apiKeyOf(request.credentials);
      const queries = [
        ...new Set(request.keywords.map((keyword) => source.toQuery(keyword)).filter(Boolean)),
      ].slice(0, source.maxKeywords);
      if (queries.length === 0) {
        throw providerErrors.invalidRequest(
          source.id,
          `Add at least one keyword to search ${source.displayName}`,
        );
      }
      const limit = Math.min(Math.max(request.limit ?? 50, 1), 500);
      const http = httpFor(apiKey, request.signal);
      const backfill = request.mode === "backfill";
      const maxPages =
        source.paging === "none" ? 1 : backfill ? source.backfillPages : source.maxPages;
      const since = request.since;
      const sinceMs = since?.getTime() ?? 0;
      const clock = now();

      const posts = new Map<string, NormalizedPost>();
      search: for (const query of queries) {
        let cursor: string | undefined;
        let until: Date | undefined;
        for (let page = 0; page < maxPages; page++) {
          if (posts.size >= limit) break search;
          const url = new URL(`${SOCIALCRAWL_API_BASE}${source.path}`);
          url.searchParams.set("query", query);
          const params = source.params({ query, since, now: clock, backfill, cursor, until });
          for (const [key, value] of Object.entries(params)) {
            if (value !== undefined && value !== "") url.searchParams.set(key, value);
          }
          const result = parseUnifiedPage(await http(url));
          if (!result) throw unexpectedSocialCrawlResponse(source.id);

          const items = result.items.flatMap((raw) => mapUnifiedPost(raw, source.idPattern) ?? []);
          let reachedSince = false;
          for (const item of items) {
            // Posts without a date are kept.
            if (item.publishedAt && item.publishedAt.getTime() < sinceMs) {
              reachedSince = true;
              continue;
            }
            const post = posts.has(item.id) ? null : source.toPost(item);
            if (post) posts.set(post.externalId, post);
          }
          if (items.length === 0 || reachedSince) break;
          if (source.paging === "cursor") {
            if (!result.nextCursor) break;
            cursor = result.nextCursor;
          } else if (source.paging === "until") {
            if (!result.hasMore) break;
            const oldest = Math.min(
              ...items.flatMap((item) => (item.publishedAt ? [item.publishedAt.getTime()] : [])),
            );
            if (!Number.isFinite(oldest) || (until && oldest >= until.getTime())) break;
            until = new Date(oldest);
          }
        }
      }

      const sorted = [...posts.values()].sort(
        (a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0),
      );
      return { posts: sorted.slice(0, limit), latestPublishedAt: sorted[0]?.publishedAt };
    },
  };
}
