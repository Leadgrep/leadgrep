/**
 * @leadgrep/providers — source provider contracts, registry, errors and HTTP helpers.
 * Adapters: Hacker News, X (via twitterapi.io) and the labelled mock provider.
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
  buildXQueries,
  createXProvider,
  normalizeTweet,
  parseXDate,
  toXTerm,
  type XProviderOptions,
} from "./adapters/x-twitterapi";
export {
  createServerProviderCredentials,
  type ProviderEnvironment,
} from "./registry/server-credentials";
export { createBuiltinProviderRegistry, type BuiltinProviderOptions } from "./registry/builtin";
