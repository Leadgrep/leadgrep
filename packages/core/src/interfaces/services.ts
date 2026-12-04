import type {
  AITokenUsage,
  Id,
  IntentAssessment,
  NormalizedPost,
  Project,
  ProviderCredentials,
  ProviderId,
  SocialProvider,
} from "@leadgrep/types";

/** Looks up source providers (implemented by `ProviderRegistry` in @leadgrep/providers). */
export interface ProviderLookup {
  find(providerId: ProviderId): SocialProvider | undefined;
  list(): SocialProvider[];
}

/**
 * Resolves decrypted credentials for a workspace's provider, server-side only.
 * The open-source app reads the workspace's encrypted credentials; a managed distribution
 * can return its own keys instead.
 */
export interface CredentialResolver {
  resolve(workspaceId: Id, providerId: ProviderId): Promise<ProviderCredentials | undefined>;
}

/**
 * Authenticated encryption for stored secrets (implemented by `createCredentialCipher`
 * in @leadgrep/security). `context` binds a ciphertext to where it is stored.
 */
export interface SecretCipher {
  encrypt(plaintext: string, context?: string): string;
  decrypt(payload: string, context?: string): string;
}

/** Project context given to the AI. */
export type ScoringContext = Pick<
  Project,
  | "name"
  | "website"
  | "productDescription"
  | "targetAudience"
  | "idealCustomerProfile"
  | "painPoints"
  | "competitors"
  | "keywords"
>;

export interface IntentScoringResult {
  assessments: IntentAssessment[];
  usage?: AITokenUsage;
}

/** Scores posts for buying intent (implemented by @leadgrep/ai). */
export interface IntentScorer {
  scorePosts(context: ScoringContext, posts: NormalizedPost[]): Promise<IntentScoringResult>;
}

/** Drafts a reply suggestion the user can copy. Never posts anything automatically. */
export interface ReplyGenerator {
  generateReply(
    context: ScoringContext,
    lead: { title: string | null; content: string; painPointSummary: string | null },
  ): Promise<string>;
}

export type MonitorRunTrigger = "scheduled" | "manual";

export interface MonitorRunJob {
  workspaceId: Id;
  monitorId: Id;
  trigger: MonitorRunTrigger;
}

export interface ProviderSearchJob {
  workspaceId: Id;
  monitorId: Id;
  runId: Id;
  provider: ProviderId;
  trigger: MonitorRunTrigger;
}

/** Enqueues discovery work (implemented by @leadgrep/queue). */
export interface DiscoveryQueue {
  /**
   * Requests a monitor run. While a run of the same monitor is still waiting or active,
   * further requests are de-duplicated and return the existing job id.
   */
  enqueueMonitorRun(job: MonitorRunJob): Promise<{ jobId: string; deduplicated: boolean }>;
  /** One search job per provider, so a failing provider never blocks the others. */
  enqueueProviderSearch(job: ProviderSearchJob): Promise<{ jobId: string }>;
}

export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };

/** Minimal structured logger port (pino-compatible). */
export interface Logger {
  debug(obj: object, message?: string): void;
  info(obj: object, message?: string): void;
  warn(obj: object, message?: string): void;
  error(obj: object, message?: string): void;
}

export const noopLogger: Logger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};
