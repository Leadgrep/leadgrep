/**
 * @leadgrep/providers — source provider contracts, registry, errors and HTTP helpers.
 * Adapters: Hacker News (official API); through SocialCrawl's one key LinkedIn, X, Reddit, Threads,
 * Bluesky, Quora and Stack Overflow (X and Reddit also through twitterapi.io, SocialData, TwexAPI
 * or redditapis.com); and the labelled mock provider.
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
  checkSocialCrawlKey,
  explainSocialCrawlStatus,
  SOCIALCRAWL_ACCOUNT_ID,
  SOCIALCRAWL_API_BASE,
  socialCrawlHttp,
  type SocialCrawlHttpOptions,
} from "./socialcrawl/client";
export {
  mapUnifiedPost,
  parseUnifiedPage,
  type UnifiedPage,
  type UnifiedPost,
} from "./socialcrawl/unified";
export {
  createSocialCrawlSourceProvider,
  toPlainQuery,
  type SocialCrawlSearchCall,
  type SocialCrawlSource,
  type SocialCrawlSourceOptions,
} from "./socialcrawl/source";
export { createSocialCrawlAccount, type LeadGrepCredentialAccount } from "./socialcrawl/account";
export {
  blueskyPostToPost,
  blueskySource,
  quoraQuestionToPost,
  quoraSource,
  quoraTimeFor,
  SOCIALCRAWL_SOURCES,
  stackOverflowQuestionToPost,
  stackOverflowSource,
  threadsPostToPost,
  threadsSource,
} from "./adapters/socialcrawl-sources";
export { mapSocialCrawlTweet, socialCrawlXService } from "./adapters/x/socialcrawl";
export { mapSocialCrawlRedditPost, socialCrawlRedditService } from "./adapters/reddit/socialcrawl";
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
