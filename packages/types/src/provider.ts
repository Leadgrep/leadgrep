import type { Id, JsonObject } from "./common";

/**
 * Provider ids shipped with the open-source distribution.
 * `ProviderId` stays an open string so other distributions can register additional providers.
 */
export const BUILTIN_PROVIDER_IDS = [
  "hackernews",
  "reddit",
  "x",
  "linkedin",
  "threads",
  "bluesky",
  "quora",
  "stackoverflow",
  "mock",
] as const;
export type BuiltinProviderId = (typeof BUILTIN_PROVIDER_IDS)[number];
export type ProviderId = BuiltinProviderId | (string & {});

export interface ProviderCapabilities {
  search: boolean;
  pagination: boolean;
  incrementalSync: boolean;
}

/** Secret material for a provider. Never sent to the browser. */
export interface ProviderCredentials {
  apiKey?: string;
  apiSecret?: string;
  /** Non-secret provider configuration (e.g. Apify actor id, Reddit user agent). */
  configuration?: JsonObject;
}

export interface ProviderValidationResult {
  valid: boolean;
  message?: string;
}

/** A post/comment normalized from any provider. */
export interface NormalizedPost {
  provider: ProviderId;
  /** Stable id of the item within its provider; used for deduplication. */
  externalId: string;
  sourceUrl: string;
  title?: string;
  content: string;
  authorName?: string;
  authorHandle?: string;
  authorProfileUrl?: string;
  publishedAt?: Date;
  metadata?: JsonObject;
}

export interface ProviderSearchRequest {
  /** Plain keywords; providers combine them using their own query syntax. */
  keywords: string[];
  /** Provider-agnostic boolean query, if the monitor defines one. */
  booleanQuery?: string;
  excludedKeywords?: string[];
  /** Only return items published after this instant (incremental sync). */
  since?: Date;
  /**
   * `backfill`: a one-off look back over a long window (from `since`). Providers whose search can
   * rank by relevance may return the best matches in the window instead of only the newest.
   * Default `incremental`: the newest posts since `since`.
   */
  mode?: "incremental" | "backfill";
  /**
   * Opaque provider state returned as `nextCursor` by the monitor's previous run (e.g. pages
   * already seen). Also passed to backfills.
   */
  cursor?: string;
  limit?: number;
  credentials?: ProviderCredentials;
  signal?: AbortSignal;
}

export interface ProviderSearchResult {
  posts: NormalizedPost[];
  /** State for the monitor's next run (stored as its cursor); omit to keep the current one on a backfill. */
  nextCursor?: string;
  /** Newest publish time seen, persisted as the incremental-sync watermark. */
  latestPublishedAt?: Date;
}

/** Contract every source provider adapter implements. */
export interface SocialProvider {
  readonly id: ProviderId;
  readonly displayName: string;
  readonly capabilities: ProviderCapabilities;
  /** Whether the provider needs user-supplied credentials before it can search. */
  readonly requiresCredentials: boolean;
  /**
   * A shared account whose one key also works for this provider (e.g. `socialcrawl`, which
   * searches many platforms). When the workspace saved that account's key and none of its own for
   * this provider, searches use the account's key, with `configuration.service` set to the account id.
   */
  readonly credentialAccount?: string;
  validateCredentials(credentials: ProviderCredentials): Promise<ProviderValidationResult>;
  searchPosts(request: ProviderSearchRequest): Promise<ProviderSearchResult>;
}

export const PROVIDER_CREDENTIAL_STATUSES = ["unvalidated", "valid", "invalid", "error"] as const;
export type ProviderCredentialStatus = (typeof PROVIDER_CREDENTIAL_STATUSES)[number];

/** Stored credential record. Encrypted fields are ciphertext and never leave the server. */
export interface ProviderCredentialRecord {
  id: Id;
  workspaceId: Id;
  provider: ProviderId;
  encryptedApiKey: string;
  encryptedApiSecret: string | null;
  configuration: JsonObject;
  status: ProviderCredentialStatus;
  lastValidatedAt: Date | null;
  lastValidationError: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * One key that unlocks several providers (e.g. SocialCrawl). Stored like a provider's credentials,
 * under the account id.
 */
export interface CredentialAccount {
  readonly id: string;
  readonly displayName: string;
  validateCredentials(credentials: ProviderCredentials): Promise<ProviderValidationResult>;
}

/** Browser-safe view of a provider connection — contains no secret material. */
export interface ProviderConnectionSummary {
  provider: ProviderId;
  /** The workspace stored its own credentials. */
  connected: boolean;
  /** The shared account this provider can use (e.g. `socialcrawl`), if any. */
  account: string | null;
  /** The workspace saved the shared account's key; used when not `connected`. */
  accountConnected: boolean;
  /** The installation has credentials for this provider (environment); used when not `connected`. */
  serverConfigured: boolean;
  /** Non-secret settings of the installation's credentials (e.g. which X service), if any. */
  serverConfiguration: JsonObject | null;
  status: ProviderCredentialStatus | null;
  lastValidatedAt: Date | null;
  configuration: JsonObject;
}
