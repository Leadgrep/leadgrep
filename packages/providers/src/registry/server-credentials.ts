import type { ProviderCredentials, ProviderId } from "../contracts/provider";
import { X_SERVICE_IDS, type XServiceId } from "../adapters/x/service";

/** Deployment-wide provider settings, as in `.env` (a subset of `@leadgrep/env`'s schema). */
export interface ProviderEnvironment {
  /** Which service the server's X key is for; when unset, the first service with a key. */
  TWITTER_API_PROVIDER?: XServiceId;
  /** twitterapi.io key. */
  TWITTER_API_KEY?: string;
  SOCIALDATA_API_KEY?: string;
  TWEX_API_KEY?: string;
  /** redditapis.com key. */
  REDDIT_API_KEY?: string;
  /** SocialCrawl key (LinkedIn). */
  SOCIALCRAWL_API_TOKEN?: string;
  /** Firecrawl key (open web). */
  FIRECRAWL_API_KEY?: string;
}

/** The X search service and key the server's environment selects, if any. */
export function serverXService(
  env: ProviderEnvironment,
): { service: XServiceId; apiKey: string } | undefined {
  const keys: Record<XServiceId, string | undefined> = {
    twitterapi: env.TWITTER_API_KEY?.trim(),
    socialdata: env.SOCIALDATA_API_KEY?.trim(),
    twexapi: env.TWEX_API_KEY?.trim(),
  };
  const service = env.TWITTER_API_PROVIDER ?? X_SERVICE_IDS.find((id) => keys[id]);
  const apiKey = service ? keys[service] : undefined;
  return service && apiKey ? { service, apiKey } : undefined;
}

/**
 * Provider credentials set for the whole installation in the environment. Workspaces' own stored
 * credentials take precedence (see core's `createCredentialResolver`).
 */
export function createServerProviderCredentials(
  env: ProviderEnvironment,
): (providerId: ProviderId) => ProviderCredentials | undefined {
  const x = serverXService(env);
  const redditKey = env.REDDIT_API_KEY?.trim();
  const linkedInKey = env.SOCIALCRAWL_API_TOKEN?.trim();
  const firecrawlKey = env.FIRECRAWL_API_KEY?.trim();
  const credentials: Partial<Record<ProviderId, ProviderCredentials>> = {
    x: x ? { apiKey: x.apiKey, configuration: { service: x.service } } : undefined,
    reddit: redditKey ? { apiKey: redditKey, configuration: { service: "redditapis" } } : undefined,
    linkedin: linkedInKey
      ? { apiKey: linkedInKey, configuration: { service: "socialcrawl" } }
      : undefined,
    firecrawl: firecrawlKey
      ? { apiKey: firecrawlKey, configuration: { content: "pages" } }
      : undefined,
  };
  return (providerId) => credentials[providerId];
}
