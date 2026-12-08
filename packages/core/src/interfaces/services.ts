import type {
  AIKeySource,
  CredentialAccount,
  AIProviderId,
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
  /** Shared accounts whose one key serves several providers (e.g. SocialCrawl). */
  findAccount?(accountId: string): CredentialAccount | undefined;
  listAccounts?(): CredentialAccount[];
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

/** The lead a reply is drafted for. All fields come from a public post: untrusted content. */
export interface ReplyContext {
  provider: ProviderId;
  /** The post's title, or the title of the thread a comment belongs to. */
  title: string | null;
  content: string;
  painPointSummary: string | null;
  relevanceSummary: string | null;
}

export interface GeneratedReply {
  reply: string;
  /** Model that wrote the draft, recorded in the lead's history. */
  model: string;
  usage?: AITokenUsage;
}

/**
 * Drafts a reply suggestion the user can edit and post themselves (implemented by @leadgrep/ai).
 * Never posts anything automatically.
 */
export interface ReplyGenerator {
  generateReply(context: ScoringContext, lead: ReplyContext): Promise<GeneratedReply>;
}

/** Which AI account to use: provider, (decrypted) key and model (null: provider default). */
export interface AISettings {
  provider: AIProviderId;
  apiKey: string;
  model: string | null;
}

/** The AI features available to one workspace, bound to one key. */
export interface AIServices {
  provider: AIProviderId;
  model: string;
  /** Whether the key is the workspace's own or the deployment-wide one. */
  source: AIKeySource;
  scorer: IntentScorer;
  replies: ReplyGenerator;
}

/** Builds AI services for a key (implemented by `createAIServiceFactory` in @leadgrep/ai). */
export interface AIServiceFactory {
  create(settings: AISettings): Omit<AIServices, "source">;
  /** Sends a minimal request with the key and model; throws (an `AIError`) when it fails. */
  verify(settings: AISettings): Promise<void>;
  defaultModel(provider: AIProviderId): string;
}

/** Finds the AI services for a workspace: its own key first, then the deployment's, else none. */
export interface AIResolver {
  resolve(workspaceId: Id): Promise<AIServices | undefined>;
}

export type MonitorRunTrigger = "scheduled" | "manual";

export interface MonitorRunJob {
  workspaceId: Id;
  monitorId: Id;
  trigger: MonitorRunTrigger;
  /** Manual backfill: look back this many days instead of from the last run. */
  backfillDays?: number;
}

export interface ProviderSearchJob {
  workspaceId: Id;
  monitorId: Id;
  runId: Id;
  provider: ProviderId;
  trigger: MonitorRunTrigger;
  backfillDays?: number;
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
