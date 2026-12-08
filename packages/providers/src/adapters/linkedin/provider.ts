import { sanitizeUntrustedText } from "@leadgrep/security";
import type { JsonObject } from "@leadgrep/types";
import type {
  LeadGrepProvider,
  NormalizedPost,
  ProviderCredentials,
} from "../../contracts/provider";
import { isProviderError, providerErrors } from "../../errors/provider-errors";
import { createServiceHttp, defaultSleep, type ServiceHttp } from "../../http/service-http";
import {
  isLinkedInServiceId,
  type LinkedInPost,
  type LinkedInSearchService,
  type LinkedInServiceId,
} from "./service";
import { SOCIALCRAWL_ACCOUNT_ID } from "../../socialcrawl/client";
import { socialCrawlService } from "./socialcrawl";

const PROVIDER_ID = "linkedin";
const LINKEDIN_URL = "https://www.linkedin.com";

/** Every supported service, in the order shown to users. */
export const LINKEDIN_SEARCH_SERVICES: Record<LinkedInServiceId, LinkedInSearchService> = {
  socialcrawl: socialCrawlService,
};
export const DEFAULT_LINKEDIN_SERVICE: LinkedInServiceId = "socialcrawl";

/**
 * Pages are paid per call (SocialCrawl: 5 credits for about 10 posts), so a run reads at most
 * 5 keywords and 2 pages each (50 credits), less when `since` cuts a page short. A backfill reads
 * the most relevant posts in its window instead, up to 3 pages per keyword (75 credits). Paging
 * also stops once a run holds `limit` posts, so no paid post is dropped.
 */
const MAX_KEYWORDS_PER_RUN = 5;
const MAX_PAGES_PER_KEYWORD = 2;
const MAX_BACKFILL_PAGES_PER_KEYWORD = 3;
const MAX_CONTENT_LENGTH = 20_000;

export interface LinkedInProviderOptions {
  /** Injectable for tests. */
  fetch?: typeof fetch;
  timeoutMs?: number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** Replaces or adds services (other distributions, tests). */
  services?: Partial<Record<LinkedInServiceId, LinkedInSearchService>>;
  /** Injectable clock for the date filter. */
  now?: () => Date;
}

/**
 * A keyword as one LinkedIn phrase search: `"crm alternative"`. Quotes and parentheses are removed
 * and the text is lower-cased so it cannot form LinkedIn's upper-case `AND`/`OR`/`NOT` operators.
 * LinkedIn treats the phrase loosely; LeadGrep's own keyword filter decides what becomes a lead.
 */
export function toLinkedInQuery(keyword: string): string {
  const cleaned = keyword
    .replace(/["()]/g, " ")
    .replace(/(^|\s)-+/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  return cleaned ? `"${cleaned}"` : "";
}

const POST_URL =
  /^https:\/\/(?:www\.)?linkedin\.com\/(?:feed\/update\/urn:li:activity:\d{6,25}|posts\/[A-Za-z0-9_%.-]+)\/?$/;
const AUTHOR_URL =
  /^https:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/(?:in|company|school|showcase)\/[A-Za-z0-9_%.-]{2,100}\/?$/;
const HANDLE = /^[A-Za-z0-9_%.-]{2,100}$/;

function clean(text: string | undefined, maxLength: number): string {
  return text ? sanitizeUntrustedText(text.trim(), { maxLength }) : "";
}

/** Converts a LinkedIn post to a LeadGrep post; `null` for posts without text. */
export function linkedInPostToPost(post: LinkedInPost, via: string): NormalizedPost | null {
  const content = clean(post.text, MAX_CONTENT_LENGTH);
  if (!content) return null;

  const authorUrl = post.authorUrl?.split(/[?#]/)[0];
  const handle =
    post.authorHandle && HANDLE.test(post.authorHandle) ? post.authorHandle : undefined;
  const metadata: JsonObject = { type: "post", via };
  const headline = clean(post.authorHeadline, 200);
  if (headline) metadata.authorHeadline = headline;
  if (post.authorType === "person" || post.authorType === "company") {
    metadata.authorType = post.authorType;
  }
  if (post.likes != null) metadata.likes = post.likes;
  if (post.comments != null) metadata.numComments = post.comments;
  if (post.shares != null) metadata.shares = post.shares;

  return {
    provider: PROVIDER_ID,
    externalId: post.id,
    sourceUrl:
      post.url && POST_URL.test(post.url)
        ? post.url
        : `${LINKEDIN_URL}/feed/update/urn:li:activity:${post.id}/`,
    content,
    authorName: clean(post.authorName, 200) || handle,
    authorHandle: handle,
    authorProfileUrl: authorUrl && AUTHOR_URL.test(authorUrl) ? authorUrl : undefined,
    publishedAt: post.publishedAt,
    metadata,
  };
}

/**
 * LinkedIn posts through a third-party search service (SocialCrawl for now;
 * `configuration.service` next to the key). Each keyword is one date-sorted search limited to
 * `since`; results are filtered, de-duplicated and returned newest first.
 */
export function createLinkedInProvider(options: LinkedInProviderOptions = {}): LeadGrepProvider {
  const services = { ...LINKEDIN_SEARCH_SERVICES, ...options.services };
  const sleep = options.sleep ?? defaultSleep;
  const now = options.now ?? (() => new Date());

  function resolve(credentials: ProviderCredentials | undefined) {
    const apiKey = credentials?.apiKey?.trim();
    if (!apiKey) {
      throw providerErrors.notConfigured(PROVIDER_ID, "Add an API key to search LinkedIn");
    }
    const chosen = credentials?.configuration?.service ?? DEFAULT_LINKEDIN_SERVICE;
    if (!isLinkedInServiceId(chosen)) {
      throw providerErrors.invalidRequest(
        PROVIDER_ID,
        `Unknown LinkedIn search service "${String(chosen).slice(0, 40)}". Choose one in provider settings.`,
      );
    }
    return { apiKey, service: services[chosen] };
  }

  function httpFor(
    service: LinkedInSearchService,
    apiKey: string,
    signal?: AbortSignal,
  ): ServiceHttp {
    return createServiceHttp({
      providerId: PROVIDER_ID,
      headers: service.authHeaders(apiKey),
      retryDelayMs: service.retryDelayMs,
      explainStatus: (status) => service.explainStatus(status),
      fetch: options.fetch,
      timeoutMs: options.timeoutMs,
      sleep,
      signal,
    });
  }

  return {
    id: PROVIDER_ID,
    displayName: "LinkedIn",
    capabilities: { search: true, pagination: true, incrementalSync: true },
    requiresCredentials: true,
    credentialAccount: SOCIALCRAWL_ACCOUNT_ID,
    metadata: {
      description:
        "Public LinkedIn posts, searched through a third-party API (LinkedIn offers no public search API).",
      availability: "experimental",
      homepageUrl: "https://www.linkedin.com",
      docsUrl: "https://github.com/Leadgrep/leadgrep/blob/main/packages/providers/README.md",
      credentialFields: [
        {
          key: "apiKey",
          label: "API key",
          description: "The key for the service chosen above.",
        },
      ],
      configFields: [
        {
          key: "service",
          label: "Service",
          required: true,
          description: "Which LinkedIn API to use.",
          defaultValue: DEFAULT_LINKEDIN_SERVICE,
          options: Object.values(services).map((service) => ({
            value: service.id,
            label: service.name,
          })),
        },
      ],
      setupInstructions: [
        ...Object.values(services).map((service) => service.setup),
        "Uses your SocialCrawl key (saved once under SocialCrawl above, or SOCIALCRAWL_API_TOKEN on the server).",
      ],
      notes: [
        "Searches public posts (not comments), up to 5 keywords and 2 pages (about 20 newest posts) each per run.",
        "A backfill run reads the most relevant posts of its window instead: up to 3 pages per keyword.",
        "LinkedIn matches loosely: search specific phrases and set match keywords (e.g. your category) to keep every result that mentions it.",
        "Paid per page: keep LinkedIn monitors to few keywords and a slow schedule.",
        "A third-party service, not an official LinkedIn API; it may change without notice.",
      ],
    },

    async validateCredentials(credentials) {
      const { apiKey, service } = resolve(credentials);
      try {
        await service.checkKey(httpFor(service, apiKey));
        return { valid: true };
      } catch (error) {
        if (isProviderError(error) && error.kind === "authentication") {
          return { valid: false, message: error.message };
        }
        throw error;
      }
    },

    async searchPosts(request) {
      const { apiKey, service } = resolve(request.credentials);
      const queries = [
        ...new Set(request.keywords.map(toLinkedInQuery).filter((query) => query.length > 4)),
      ].slice(0, MAX_KEYWORDS_PER_RUN);
      if (queries.length === 0) {
        throw providerErrors.invalidRequest(
          PROVIDER_ID,
          "Add at least one keyword to search LinkedIn",
        );
      }
      const limit = Math.min(Math.max(request.limit ?? 50, 1), 500);
      const http = httpFor(service, apiKey, request.signal);
      const since = request.since;
      const sinceMs = since?.getTime() ?? 0;
      const clock = now();
      const backfill = request.mode === "backfill";
      const order = backfill ? "relevance" : "date";
      const maxPages = backfill ? MAX_BACKFILL_PAGES_PER_KEYWORD : MAX_PAGES_PER_KEYWORD;

      const posts = new Map<string, NormalizedPost>();
      search: for (const query of queries) {
        let cursor: string | undefined;
        for (let page = 0; page < maxPages; page++) {
          if (posts.size >= limit) break search;
          const result = await service.searchPage(
            { query, since, now: clock, order, cursor },
            http,
          );
          for (const item of result.posts) {
            // Posts without a date are kept.
            if (item.publishedAt && item.publishedAt.getTime() < sinceMs) continue;
            const post = posts.has(item.id) ? null : linkedInPostToPost(item, service.name);
            if (post) posts.set(post.externalId, post);
          }
          if (!result.nextCursor || result.posts.length === 0) break;
          // Newest first: a page cut short by `since` is the last with new posts. (Relevance
          // order is not by date, so a backfill keeps paging; pages emptied by `since` are free.)
          const cutShort = result.pageSize != null && result.posts.length < result.pageSize;
          if (!backfill && cutShort) break;
          cursor = result.nextCursor;
        }
      }

      const sorted = [...posts.values()].sort(
        (a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0),
      );
      return { posts: sorted.slice(0, limit), latestPublishedAt: sorted[0]?.publishedAt };
    },
  };
}
