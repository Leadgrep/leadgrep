import type {
  LeadGrepProvider,
  NormalizedPost,
  ProviderCredentials,
} from "../../contracts/provider";
import { isProviderError, providerErrors } from "../../errors/provider-errors";
import { createServiceHttp, defaultSleep } from "../../http/service-http";
import { isXServiceId, type XHttp, type XSearchService, type XServiceId } from "./service";
import { buildXQueries, tweetToPost, X_PROVIDER_ID } from "./shared";
import { SOCIALCRAWL_ACCOUNT_ID, SOCIALCRAWL_KEY_STEP } from "../../socialcrawl/client";
import { socialCrawlXService } from "./socialcrawl";
import { twexApiService } from "./twexapi";

/** Every supported service: SocialCrawl (the default) and TwexAPI as a standalone alternative. */
export const X_SEARCH_SERVICES: Record<XServiceId, XSearchService> = {
  socialcrawl: socialCrawlXService,
  twexapi: twexApiService,
};

/** Used when credentials name no service: SocialCrawl, whose one key searches every paid source. */
export const DEFAULT_X_SERVICE: XServiceId = "socialcrawl";
/** Services LeadGrep used to offer; keys saved for them must be replaced. */
const RETIRED_X_SERVICES: Record<string, string> = {
  twitterapi: "twitterapi.io",
  socialdata: "SocialData",
};

/** Up to ~20 tweets per page; 5 pages (~100 tweets, a few cents at most) per query and run. */
const MAX_PAGES_PER_QUERY = 5;
/** Attempts for answers worth retrying (429 rate limits and 5xx hiccups). */
const MAX_ATTEMPTS = 4;

export interface XProviderOptions {
  /** Injectable for tests. */
  fetch?: typeof fetch;
  timeoutMs?: number;
  /** Waits between retries. Injectable for tests. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** Replaces or adds services (other distributions, tests). */
  services?: Partial<Record<XServiceId, XSearchService>>;
}

/**
 * X (Twitter) through a third-party search service: SocialCrawl (default) or
 * TwexAPI (`configuration.service`, next to the key). Keywords become `OR` queries with exclusions
 * and `since_time` for incremental sync; results are paged up to a fixed cap, de-duplicated by
 * tweet id (the same across services) and returned newest first. Retweets are skipped.
 */
export function createXProvider(options: XProviderOptions = {}): LeadGrepProvider {
  const services = { ...X_SEARCH_SERVICES, ...options.services };
  const sleep = options.sleep ?? defaultSleep;

  function resolve(credentials: ProviderCredentials | undefined) {
    const apiKey = credentials?.apiKey?.trim();
    if (!apiKey) {
      throw providerErrors.notConfigured(X_PROVIDER_ID, "Add an API key to search X");
    }
    const chosen = credentials?.configuration?.service ?? DEFAULT_X_SERVICE;
    const retired = typeof chosen === "string" ? RETIRED_X_SERVICES[chosen] : undefined;
    if (retired) {
      throw providerErrors.invalidRequest(
        X_PROVIDER_ID,
        `${retired} is no longer supported for X. Remove its key under Providers to use SocialCrawl, or save a TwexAPI key.`,
      );
    }
    if (!isXServiceId(chosen)) {
      throw providerErrors.invalidRequest(
        X_PROVIDER_ID,
        `Unknown X search service "${String(chosen).slice(0, 40)}". Choose one in provider settings.`,
      );
    }
    return { apiKey, service: services[chosen] };
  }

  /** HTTP for one service and key: auth header, retries spaced for its rate limits, clear errors. */
  function httpFor(service: XSearchService, apiKey: string, signal?: AbortSignal): XHttp {
    return createServiceHttp({
      providerId: X_PROVIDER_ID,
      headers: service.authHeaders(apiKey),
      retryDelayMs: service.retryDelayMs,
      explainStatus: (status) => service.explainStatus(status),
      maxAttempts: MAX_ATTEMPTS,
      fetch: options.fetch,
      timeoutMs: options.timeoutMs,
      sleep,
      signal,
    });
  }

  return {
    id: X_PROVIDER_ID,
    displayName: "X (Twitter)",
    capabilities: { search: true, pagination: true, incrementalSync: true },
    requiresCredentials: true,
    credentialAccount: SOCIALCRAWL_ACCOUNT_ID,
    metadata: {
      description: "Public posts and replies on X that match your keywords.",
      availability: "experimental",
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
          // The section offers standalone services first; SocialCrawl here means a separate key.
          defaultValue: "twexapi",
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
        "1 SocialCrawl credit per page of about 20 tweets; at most 5 pages per query and run.",
      ],
      standaloneSetup: [
        ...Object.values(services)
          .filter((service) => service.id !== SOCIALCRAWL_ACCOUNT_ID)
          .map((service) => service.setup),
        "Save its key here for this workspace, or set TWEX_API_KEY and TWITTER_API_PROVIDER=twexapi on the server.",
      ],
      notes: [
        "Searched through a paid third-party service, not the official X API; it may change without notice.",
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
      const queries = buildXQueries(request.keywords, {
        excludedKeywords: request.excludedKeywords,
        since: request.since,
      });
      if (queries.length === 0) {
        throw providerErrors.invalidRequest(X_PROVIDER_ID, "Add at least one keyword to search X");
      }
      const limit = Math.min(Math.max(request.limit ?? 50, 1), 500);
      const http = httpFor(service, apiKey, request.signal);

      const posts = new Map<string, NormalizedPost>();
      for (const query of queries) {
        let cursor: string | undefined;
        let read = 0;
        for (let page = 0; page < MAX_PAGES_PER_QUERY && read < limit; page++) {
          const result = await service.searchPage(query, cursor, http);
          read += result.tweets.length;
          for (const tweet of result.tweets) {
            const post = posts.has(tweet.id) ? null : tweetToPost(tweet, service.name);
            if (post) posts.set(post.externalId, post);
          }
          if (!result.nextCursor || result.tweets.length === 0) break;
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
