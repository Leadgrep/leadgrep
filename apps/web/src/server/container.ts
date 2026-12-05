import { describeAIConfiguration, type AIConfiguration, type AIEnvironment } from "@leadgrep/ai";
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
  createWorkspaceService,
  type DiscoveryQueue,
  type LeadService,
  type Logger,
  type MonitorService,
  type ProjectService,
  type ProviderCredentialService,
  type StatisticsService,
  type WorkspaceService,
} from "@leadgrep/core";
import { createRepositories, createUnitOfWork, type Database } from "@leadgrep/database";
import { createBuiltinProviderRegistry, type ProviderRegistry } from "@leadgrep/providers";
import { createCredentialCipher, type RateLimiter } from "@leadgrep/security";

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
  providers: ProviderRegistry;
  /** AI scoring status, derived from the shared AI_* environment (scoring runs in the worker). */
  ai: AIConfiguration;
  /** Per-user limit on API write requests. */
  writeRateLimiter: RateLimiter;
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

  return {
    auth,
    sessions: createSessionProvider(auth),
    memberships: createDatabaseMembershipLookup(options.db),
    workspaces: createWorkspaceService({ repositories }),
    projects: createProjectService({ repositories }),
    monitors: createMonitorService({ repositories, providers, queue: options.queue }),
    leads: createLeadService({ repositories, unitOfWork, logger: options.logger }),
    credentials: createProviderCredentialService({ repositories, providers, cipher }),
    statistics: createStatisticsService({ repositories }),
    providers,
    ai: describeAIConfiguration(options.ai),
    writeRateLimiter: options.writeRateLimiter,
    logger: options.logger,
    trustedOrigins: [new URL(options.appUrl).origin],
  };
}
