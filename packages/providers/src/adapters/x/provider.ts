import type {
  LeadGrepProvider,
  NormalizedPost,
  ProviderCredentials,
} from "../../contracts/provider";
import { isProviderError, providerErrors, ProviderError } from "../../errors/provider-errors";
import { fetchJson } from "../../http/fetch-json";
import { isXServiceId, type XHttp, type XSearchService, type XServiceId } from "./service";
import { buildXQueries, tweetToPost, X_PROVIDER_ID } from "./shared";
import { socialDataService } from "./socialdata";
import { twexApiService } from "./twexapi";
import { twitterApiService } from "./twitterapi";

/** Every supported service, in the order shown to users. */
export const X_SEARCH_SERVICES: Record<XServiceId, XSearchService> = {
  twitterapi: twitterApiService,
  socialdata: socialDataService,
  twexapi: twexApiService,
};

/** Credentials saved before the service choice existed were twitterapi.io keys. */
export const DEFAULT_X_SERVICE: XServiceId = "twitterapi";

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

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });
}

/**
 * X (Twitter) through a third-party search service the user chooses: twitterapi.io, SocialData or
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
    return async (url, init = {}) => {
      for (let attempt = 1; ; attempt++) {
        try {
          return await fetchJson(url, {
            providerId: X_PROVIDER_ID,
            method: init.method,
            body: init.body,
            headers: service.authHeaders(apiKey),
            fetch: options.fetch,
            timeoutMs: options.timeoutMs ?? 30_000,
            signal,
          });
        } catch (error) {
          if (!isProviderError(error)) throw error;
          const retry =
            error.retryable &&
            (error.status === 429 || (error.status ?? 0) >= 500) &&
            attempt < MAX_ATTEMPTS;
          if (retry) {
            await sleep(Math.max(service.retryDelayMs, error.retryAfterMs ?? 0), signal);
            continue;
          }
          const explained = error.status ? service.explainStatus(error.status) : undefined;
          if (!explained) throw error;
          throw new ProviderError({
            kind: explained.kind,
            providerId: X_PROVIDER_ID,
            message: explained.message,
            retryable: false,
            status: error.status,
          });
        }
      }
    };
  }

  return {
    id: X_PROVIDER_ID,
    displayName: "X (Twitter)",
    capabilities: { search: true, pagination: true, incrementalSync: true },
    requiresCredentials: true,
    metadata: {
      description:
        "Public posts and replies on X, searched through a third-party service of your choice.",
      availability: "experimental",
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
          description: "Which X search API to use. Each needs its own account and key.",
          defaultValue: DEFAULT_X_SERVICE,
          options: Object.values(services).map((service) => ({
            value: service.id,
            label: service.name,
          })),
        },
      ],
      setupInstructions: [
        ...Object.values(services).map((service) => service.setup),
        "Choose the service, paste its key and save; or set its key on the server for every workspace (see .env.example).",
      ],
      notes: [
        "These are paid third-party services, not the official X API. Each run reads at most about 100 tweets per query.",
        "Their APIs may change without notice.",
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
