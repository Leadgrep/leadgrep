import {
  createAIServiceFactory,
  createServerAIServices,
  describeAIConfiguration,
  type AIConfiguration,
  type AIEnvironment,
} from "@leadgrep/ai";
import {
  createAuth,
  createDatabaseMembershipLookup,
  createSessionProvider,
  type Auth,
  type MembershipLookup,
  type SessionProvider,
} from "@leadgrep/auth";
import {
  createLeadService,
  createMonitorService,
  createProjectService,
  createProviderCredentialService,
  createStatisticsService,
  createWorkspaceAIService,
  createWorkspaceService,
  type AIServiceFactory,
  type DiscoveryQueue,
  type LeadService,
  type Logger,
  type MonitorService,
  type ProjectService,
  type ProviderCredentialService,
  type StatisticsService,
  type WorkspaceAIService,
  type WorkspaceService,
} from "@leadgrep/core";
import { createRepositories, createUnitOfWork, type Database } from "@leadgrep/database";
import {
  createBuiltinProviderRegistry,
  createServerProviderCredentials,
  type ProviderEnvironment,
  type ProviderRegistry,
} from "@leadgrep/providers";
import { createCredentialCipher, type RateLimiter } from "@leadgrep/security";

/** A reply draft is generated while the user waits; give up well before proxies time out. */
const REPLY_TIMEOUT_MS = 45_000;

/** Everything the web app's server code needs. Built once per process (see runtime.ts). */
export interface ServerContainer {
  auth: Auth;
  sessions: SessionProvider;
  memberships: MembershipLookup;
  workspaces: WorkspaceService;
  projects: ProjectService;
  monitors: MonitorService;
  leads: LeadService;
  credentials: ProviderCredentialService;
  statistics: StatisticsService;
  /** Each workspace's own AI key (bring your own key), with the server's key as the fallback. */
  workspaceAI: WorkspaceAIService;
  providers: ProviderRegistry;
  /**
   * The server-wide AI key's status (AI_* environment). Workspaces may use their own key instead;
   * see `workspaceAI`. Scoring runs in the worker; reply drafting runs here, in the request.
   */
  ai: AIConfiguration;
  /** Per-user limit on API write requests. */
  writeRateLimiter: RateLimiter;
  /** Per-user limit on AI reply drafts, which cost money on the deployment's AI account. */
  aiRateLimiter: RateLimiter;
  logger: Logger;
  /** Origins allowed to send state-changing API requests (the app's own origin). */
  trustedOrigins: string[];
}

export interface ServerContainerOptions {
  db: Database;
  /** AUTH_SECRET */
  authSecret: string;
  /** APP_URL */
  appUrl: string;
  /** ENCRYPTION_KEY — fails fast when missing or malformed. */
  encryptionKey: string;
  ai: AIEnvironment;
  enableMockProvider: boolean;
  /** Needed for "run now". Without it, run-now requests fail with a clear error. */
  queue?: DiscoveryQueue;
  writeRateLimiter: RateLimiter;
  aiRateLimiter: RateLimiter;
  /** Builds AI clients for a key. Default: the real Gemini/OpenAI adapters. */
  aiFactory?: AIServiceFactory;
  /** Provider keys set for the whole installation (shown as "server key" in provider settings). */
  providerEnv?: ProviderEnvironment;
  logger: Logger;
  /** Better Auth's own sign-in/sign-up rate limiting. Default true; disable only in tests. */
  authRateLimit?: boolean;
}

export function createServerContainer(options: ServerContainerOptions): ServerContainer {
  const cipher = createCredentialCipher(options.encryptionKey);
  const repositories = createRepositories(options.db);
  const unitOfWork = createUnitOfWork(options.db);
  const providers = createBuiltinProviderRegistry({ enableMock: options.enableMockProvider });
  const auth = createAuth({
    db: options.db,
    secret: options.authSecret,
    baseURL: options.appUrl,
    rateLimit: options.authRateLimit ?? true,
  });

  const aiFactory = options.aiFactory ?? createAIServiceFactory({ timeoutMs: REPLY_TIMEOUT_MS });
  const workspaceAI = createWorkspaceAIService({
    repositories,
    cipher,
    factory: aiFactory,
    server: createServerAIServices(options.ai, aiFactory),
    logger: options.logger,
  });

  return {
    auth,
    sessions: createSessionProvider(auth),
    memberships: createDatabaseMembershipLookup(options.db),
    workspaces: createWorkspaceService({ repositories }),
    projects: createProjectService({ repositories }),
    monitors: createMonitorService({ repositories, providers, queue: options.queue }),
    leads: createLeadService({
      repositories,
      unitOfWork,
      logger: options.logger,
      ai: workspaceAI.resolver,
    }),
    credentials: createProviderCredentialService({
      repositories,
      providers,
      cipher,
      serverCredentials: createServerProviderCredentials(options.providerEnv ?? {}),
    }),
    statistics: createStatisticsService({ repositories }),
    workspaceAI,
    providers,
    ai: describeAIConfiguration(options.ai),
    writeRateLimiter: options.writeRateLimiter,
    aiRateLimiter: options.aiRateLimiter,
    logger: options.logger,
    trustedOrigins: [new URL(options.appUrl).origin],
  };
}
