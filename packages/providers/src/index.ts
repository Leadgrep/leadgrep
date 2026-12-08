/**
 * @leadgrep/providers — source provider contracts, registry, errors and HTTP helpers.
 * Adapters: Hacker News, LinkedIn (via SocialCrawl), Reddit (via redditapis.com), X (via twitterapi.io,
 * SocialData or TwexAPI), the open web (via Firecrawl) and the labelled mock provider.
 */
export type {
  LeadGrepProvider,
  NormalizedPost,
  ProviderAvailability,
  ProviderCapabilities,
  ProviderConfigField,
  ProviderCredentialField,
  ProviderCredentials,
  ProviderId,
  ProviderMetadata,
  ProviderSearchRequest,
  ProviderSearchResult,
  ProviderValidationResult,
  SocialProvider,
} from "./contracts/provider";
export {
  isProviderError,
  isRetryableProviderError,
  ProviderError,
  providerErrors,
  type ProviderErrorKind,
} from "./errors/provider-errors";
export { fetchJson, parseRetryAfter, type FetchJsonOptions } from "./http/fetch-json";
export { ProviderRegistry } from "./registry/provider-registry";
export {
  createHackerNewsProvider,
  normalizeHackerNewsHit,
  type HackerNewsProviderOptions,
} from "./adapters/hackernews";
export { createMockProvider, MOCK_LABEL } from "./adapters/mock";
export {
  createXProvider,
  DEFAULT_X_SERVICE,
  X_SEARCH_SERVICES,
  type XProviderOptions,
} from "./adapters/x/provider";
export {
  isXServiceId,
  X_SERVICE_IDS,
  type XHttp,
  type XSearchPage,
  type XSearchService,
  type XServiceId,
} from "./adapters/x/service";
export { buildXQueries, parseXDate, toXTerm, tweetToPost, type XTweet } from "./adapters/x/shared";
export {
  createLinkedInProvider,
  DEFAULT_LINKEDIN_SERVICE,
  LINKEDIN_SEARCH_SERVICES,
  linkedInPostToPost,
  toLinkedInQuery,
  type LinkedInProviderOptions,
} from "./adapters/linkedin/provider";
export {
  isLinkedInServiceId,
  LINKEDIN_SERVICE_IDS,
  type LinkedInPost,
  type LinkedInPageRequest,
  type LinkedInSearchPage,
  type LinkedInSearchService,
  type LinkedInServiceId,
} from "./adapters/linkedin/service";
export {
  createRedditProvider,
  DEFAULT_REDDIT_SERVICE,
  REDDIT_SEARCH_SERVICES,
  redditPostToPost,
  timeWindowFor,
  toRedditQuery,
  type RedditProviderOptions,
} from "./adapters/reddit/provider";
export {
  isRedditServiceId,
  REDDIT_SERVICE_IDS,
  type RedditPost,
  type RedditSearchPage,
  type RedditSearchService,
  type RedditServiceId,
  type RedditTimeWindow,
} from "./adapters/reddit/service";
export {
  createFirecrawlProvider,
  decodeSeenPages,
  encodeSeenPages,
  FIRECRAWL_CONTENT_MODES,
  FIRECRAWL_EXCLUDED_DOMAINS,
  markdownToText,
  pagePublishedAt,
  toSearchDomains,
  webPageToPost,
  type FirecrawlContentMode,
  type FirecrawlProviderOptions,
} from "./adapters/firecrawl/provider";
export {
  explainFirecrawlStatus,
  FIRECRAWL_API_BASE,
  remainingCredits,
  scrapePage,
  searchWeb,
  timeFilterFor,
  toWebQuery,
  type ScrapedPage,
  type WebResult,
} from "./adapters/firecrawl/api";
export {
  createRobotsChecker,
  isAllowedByRobots,
  parseRobots,
  type RobotsVerdict,
} from "./adapters/firecrawl/robots";
export {
  isOnDomain,
  normalizeWebUrl,
  pageKey,
  resolveResultUrl,
  siteOf,
} from "./adapters/firecrawl/urls";
export {
  createServiceHttp,
  type ExplainStatus,
  type ServiceHttp,
  type ServiceHttpOptions,
} from "./http/service-http";
export {
  createServerProviderCredentials,
  serverXService,
  type ProviderEnvironment,
} from "./registry/server-credentials";
export { createBuiltinProviderRegistry, type BuiltinProviderOptions } from "./registry/builtin";
