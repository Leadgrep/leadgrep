import { sanitizeUntrustedText, toSafeExternalUrl } from "@leadgrep/security";
import type { JsonObject } from "@leadgrep/types";
import type {
  LeadGrepProvider,
  NormalizedPost,
  ProviderCredentials,
} from "../../contracts/provider";
import { isProviderError, providerErrors } from "../../errors/provider-errors";
import { createServiceHttp, defaultSleep, type ServiceHttp } from "../../http/service-http";
import { SOCIALCRAWL_ACCOUNT_ID, SOCIALCRAWL_KEY_STEP } from "../../socialcrawl/client";
import { redditApisService } from "./redditapis";
import { socialCrawlRedditService } from "./socialcrawl";
import {
  isRedditServiceId,
  type RedditPost,
  type RedditSearchService,
  type RedditServiceId,
  type RedditTimeWindow,
} from "./service";

const PROVIDER_ID = "reddit";
const REDDIT_URL = "https://www.reddit.com";

/** Every supported service, in the order shown to users. */
export const REDDIT_SEARCH_SERVICES: Record<RedditServiceId, RedditSearchService> = {
  socialcrawl: socialCrawlRedditService,
  redditapis: redditApisService,
};
/** The service new keys are for: SocialCrawl, whose one key searches every paid source. */
export const DEFAULT_REDDIT_SERVICE: RedditServiceId = "socialcrawl";
/** Credentials saved before the service choice existed were redditapis.com keys. */
const LEGACY_REDDIT_SERVICE: RedditServiceId = "redditapis";

/** One search per keyword: at most 10 keywords and 2 pages (≤ 200 posts) each per run. */
const MAX_KEYWORDS_PER_RUN = 10;
const MAX_PAGES_PER_KEYWORD = 2;
const MAX_CONTENT_LENGTH = 20_000;

export interface RedditProviderOptions {
  /** Injectable for tests. */
  fetch?: typeof fetch;
  timeoutMs?: number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** Replaces or adds services (other distributions, tests). */
  services?: Partial<Record<RedditServiceId, RedditSearchService>>;
  /** Injectable clock for the time window. */
  now?: () => Date;
}

/**
 * A keyword as one exact-phrase Reddit search: `"crm alternative"`. Quotes, parentheses, colons
 * (`subreddit:`, `author:`) and leading `-` are removed from user input so it cannot change the query.
 */
export function toRedditQuery(keyword: string): string {
  const cleaned = keyword
    .replace(/["():]/g, " ")
    .replace(/(^|\s)-+/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned ? `"${cleaned}"` : "";
}

/** The narrowest Reddit time filter that still reaches back to `since`. */
export function timeWindowFor(since: Date | undefined, now: Date): RedditTimeWindow {
  if (!since) return "week";
  const hours = (now.getTime() - since.getTime()) / 3_600_000;
  if (hours <= 1) return "hour";
  if (hours <= 24) return "day";
  if (hours <= 24 * 7) return "week";
  if (hours <= 24 * 30) return "month";
  if (hours <= 24 * 365) return "year";
  return "all";
}

function decodeEntities(text: string): string {
  return text
    .replace(/&#x200B;/gi, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

function clean(text: string | undefined, maxLength = MAX_CONTENT_LENGTH): string {
  if (!text) return "";
  const decoded = decodeEntities(text).trim();
  if (decoded === "[removed]" || decoded === "[deleted]") return "";
  return sanitizeUntrustedText(decoded, { maxLength });
}

const PERMALINK = /^\/r\/[A-Za-z0-9_]{2,21}\/comments\/[a-z0-9]{1,16}(\/[A-Za-z0-9_%-]*)?\/?$/;
const USERNAME = /^[A-Za-z0-9_-]{3,20}$/;
const SUBREDDIT = /^[A-Za-z0-9_]{2,21}$/;

/** Converts a Reddit post to a LeadGrep post; `null` for removed or empty posts. */
export function redditPostToPost(post: RedditPost, via: string): NormalizedPost | null {
  const title = clean(post.title, 500);
  const body = clean(post.text);
  const content = body || title;
  if (!content) return null;

  const author = post.author && USERNAME.test(post.author) ? post.author : undefined;
  const subreddit = post.subreddit && SUBREDDIT.test(post.subreddit) ? post.subreddit : undefined;
  const metadata: JsonObject = { type: "post", via };
  if (subreddit) metadata.subreddit = subreddit;
  if (post.score != null) metadata.score = post.score;
  if (post.comments != null) metadata.numComments = post.comments;
  if (post.upvoteRatio != null) metadata.upvoteRatio = post.upvoteRatio;
  const flair = clean(post.flair, 100);
  if (flair) metadata.flair = flair;
  if (post.over18) metadata.over18 = true;
  const linkedUrl = post.isSelf === false ? toSafeExternalUrl(post.linkUrl) : undefined;
  if (linkedUrl) metadata.linkedUrl = linkedUrl;

  return {
    provider: PROVIDER_ID,
    externalId: post.id,
    sourceUrl:
      post.permalink && PERMALINK.test(post.permalink)
        ? `${REDDIT_URL}${post.permalink}`
        : `${REDDIT_URL}/comments/${post.id}/`,
    title: title || undefined,
    content,
    authorName: author,
    authorHandle: author,
    authorProfileUrl: author ? `${REDDIT_URL}/user/${author}` : undefined,
    publishedAt: post.createdAt,
    metadata,
  };
}

/**
 * Reddit posts through a third-party search service (SocialCrawl or redditapis.com; `configuration.service`
 * next to the key). Each keyword is one exact-phrase search over the narrowest time window that
 * covers `since`; results are filtered to `since`, de-duplicated and returned newest first.
 */
export function createRedditProvider(options: RedditProviderOptions = {}): LeadGrepProvider {
  const services = { ...REDDIT_SEARCH_SERVICES, ...options.services };
  const sleep = options.sleep ?? defaultSleep;
  const now = options.now ?? (() => new Date());

  function resolve(credentials: ProviderCredentials | undefined) {
    const apiKey = credentials?.apiKey?.trim();
    if (!apiKey) {
      throw providerErrors.notConfigured(PROVIDER_ID, "Add an API key to search Reddit");
    }
    const chosen = credentials?.configuration?.service ?? LEGACY_REDDIT_SERVICE;
    if (!isRedditServiceId(chosen)) {
      throw providerErrors.invalidRequest(
        PROVIDER_ID,
        `Unknown Reddit search service "${String(chosen).slice(0, 40)}". Choose one in provider settings.`,
      );
    }
    return { apiKey, service: services[chosen] };
  }

  function httpFor(
    service: RedditSearchService,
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
    displayName: "Reddit",
    capabilities: { search: true, pagination: true, incrementalSync: true },
    requiresCredentials: true,
    credentialAccount: SOCIALCRAWL_ACCOUNT_ID,
    metadata: {
      description: "Public Reddit posts that match your keywords.",
      availability: "experimental",
      homepageUrl: "https://www.reddit.com",
      docsUrl: "https://github.com/Leadgrep/leadgrep/blob/main/packages/providers/README.md",
      credentialFields: [
        {
          key: "apiKey",
          label: "API key",
          description: "The key for the service chosen above. Stored encrypted.",
        },
      ],
      configFields: [
        {
          key: "service",
          label: "Service",
          required: true,
          description: "Which service this key is for.",
          // The section offers the standalone service first; SocialCrawl here means a separate key.
          defaultValue: "redditapis",
          options: [
            ...Object.values(services).filter((service) => service.id !== SOCIALCRAWL_ACCOUNT_ID),
            ...Object.values(services).filter((service) => service.id === SOCIALCRAWL_ACCOUNT_ID),
          ].map((service) => ({
            value: service.id,
            label:
              service.id === SOCIALCRAWL_ACCOUNT_ID
                ? `${service.name} (a different key)`
                : service.name,
          })),
        },
      ],
      setupInstructions: [
        SOCIALCRAWL_KEY_STEP,
        "1 SocialCrawl credit per page of 25 posts; at most 2 pages per keyword and run.",
      ],
      standaloneSetup: [
        ...Object.values(services)
          .filter((service) => service.id !== SOCIALCRAWL_ACCOUNT_ID)
          .map((service) => service.setup),
        "Save its key here for this workspace, or set REDDIT_API_KEY and REDDIT_API_PROVIDER=redditapis on the server.",
      ],
      notes: [
        "Searches posts (not comments), up to 10 keywords per run, each as an exact phrase.",
        "Searched through a paid third-party service, not Reddit's official API (closed to most new apps); it may change without notice.",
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
        ...new Set(request.keywords.map(toRedditQuery).filter((query) => query.length > 2)),
      ].slice(0, MAX_KEYWORDS_PER_RUN);
      if (queries.length === 0) {
        throw providerErrors.invalidRequest(
          PROVIDER_ID,
          "Add at least one keyword to search Reddit",
        );
      }
      const limit = Math.min(Math.max(request.limit ?? 50, 1), 500);
      const window = timeWindowFor(request.since, now());
      const http = httpFor(service, apiKey, request.signal);
      const since = request.since?.getTime() ?? 0;

      const posts = new Map<string, NormalizedPost>();
      for (const query of queries) {
        let cursor: string | undefined;
        for (let page = 0; page < MAX_PAGES_PER_KEYWORD; page++) {
          const result = await service.searchPage(query, window, cursor, http);
          for (const item of result.posts) {
            // The window is wider than `since`; posts without a date are kept.
            if (item.createdAt && item.createdAt.getTime() < since) continue;
            const post = posts.has(item.id) ? null : redditPostToPost(item, service.name);
            if (post) posts.set(post.externalId, post);
          }
          if (!result.nextCursor || result.posts.length === 0) break;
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
