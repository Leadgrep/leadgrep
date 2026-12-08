import type { ProviderCredentials, ProviderId } from "../contracts/provider";
import type { RedditServiceId } from "../adapters/reddit/service";
import { X_SERVICE_IDS, type XServiceId } from "../adapters/x/service";
import { SOCIALCRAWL_SOURCES } from "../adapters/socialcrawl-sources";
import { SOCIALCRAWL_ACCOUNT_ID } from "../socialcrawl/client";

/** Deployment-wide provider settings, as in `.env` (a subset of `@leadgrep/env`'s schema). */
export interface ProviderEnvironment {
  /** Which service X uses; when unset, SocialCrawl if its key is set, else the first X-only key. */
  TWITTER_API_PROVIDER?: XServiceId;
  /** twitterapi.io key. */
  TWITTER_API_KEY?: string;
  SOCIALDATA_API_KEY?: string;
  TWEX_API_KEY?: string;
  /** Which service Reddit uses; when unset, SocialCrawl if its key is set, else redditapis.com. */
  REDDIT_API_PROVIDER?: RedditServiceId;
  /** redditapis.com key. */
  REDDIT_API_KEY?: string;
  /** SocialCrawl key: LinkedIn, Threads, Bluesky, Quora and Stack Overflow, and X and Reddit too. */
  SOCIALCRAWL_API_TOKEN?: string;
}

/**
 * The X search service and key the server's environment selects, if any: the service
 * `TWITTER_API_PROVIDER` names, else SocialCrawl (the default), else the first X-only key
 * (twitterapi.io, SocialData, TwexAPI), kept as standalone alternatives.
 */
export function serverXService(
  env: ProviderEnvironment,
): { service: XServiceId; apiKey: string } | undefined {
  const keys: Record<XServiceId, string | undefined> = {
    socialcrawl: env.SOCIALCRAWL_API_TOKEN?.trim(),
    twitterapi: env.TWITTER_API_KEY?.trim(),
    socialdata: env.SOCIALDATA_API_KEY?.trim(),
    twexapi: env.TWEX_API_KEY?.trim(),
  };
  const service = env.TWITTER_API_PROVIDER ?? X_SERVICE_IDS.find((id) => keys[id]);
  const apiKey = service ? keys[service] : undefined;
  return service && apiKey ? { service, apiKey } : undefined;
}

/**
 * The Reddit search service and key the server's environment selects, if any: the service
 * `REDDIT_API_PROVIDER` names, else SocialCrawl (the default), else redditapis.com.
 */
export function serverRedditService(
  env: ProviderEnvironment,
): { service: RedditServiceId; apiKey: string } | undefined {
  const keys: Record<RedditServiceId, string | undefined> = {
    socialcrawl: env.SOCIALCRAWL_API_TOKEN?.trim(),
    redditapis: env.REDDIT_API_KEY?.trim(),
  };
  const service =
    env.REDDIT_API_PROVIDER ??
    (keys.socialcrawl ? "socialcrawl" : keys.redditapis ? "redditapis" : undefined);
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
  const reddit = serverRedditService(env);
  const socialCrawlKey = env.SOCIALCRAWL_API_TOKEN?.trim();
  const socialCrawl = socialCrawlKey
    ? { apiKey: socialCrawlKey, configuration: { service: SOCIALCRAWL_ACCOUNT_ID } }
    : undefined;
  const credentials: Partial<Record<ProviderId, ProviderCredentials>> = {
    [SOCIALCRAWL_ACCOUNT_ID]: socialCrawl,
    x: x ? { apiKey: x.apiKey, configuration: { service: x.service } } : undefined,
    reddit: reddit
      ? { apiKey: reddit.apiKey, configuration: { service: reddit.service } }
      : undefined,
    linkedin: socialCrawl,
  };
  for (const source of SOCIALCRAWL_SOURCES) credentials[source.id] = socialCrawl;
  return (providerId) => credentials[providerId];
}
