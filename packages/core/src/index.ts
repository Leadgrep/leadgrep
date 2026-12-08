/**
 * @leadgrep/core — framework-agnostic business logic.
 *
 * Services are created with explicit dependencies (repositories, queue, providers, clock…), so the
 * same logic runs in the web app, the worker and other distributions.
 */

// Errors
export {
  BusinessValidationError,
  ConflictError,
  DomainError,
  InvalidStateError,
  isDomainError,
  NotFoundError,
  type DomainErrorCode,
} from "./errors";

// Domain rules
export {
  BooleanQuerySyntaxError,
  extractSearchTerms,
  matchesBooleanQuery,
  normalizeForMatching,
  parseBooleanQuery,
  type BooleanQueryNode,
} from "./domain/boolean-query";
export {
  filterPosts,
  MAX_LEAD_CONTENT_LENGTH,
  tidyPost,
  type PostFilterResult,
  type PostFilterRules,
  type PostRejectionReason,
} from "./domain/post-filter";
export { isLeadStatus, isLeadStatusChange, OPEN_LEAD_STATUSES } from "./domain/lead-status";
export {
  addMinutes,
  hasSearchTerms,
  initialNextRunAt,
  nextRunAfterDispatch,
  rescheduleForInterval,
} from "./domain/monitor-schedule";
export { startOfDayInTimeZone } from "./domain/time";

// Events
export {
  createCompositeEventPublisher,
  noopEventPublisher,
  type DomainEvent,
  type EventPublisher,
  type LeadsDiscoveredEvent,
  type LeadReplyGeneratedEvent,
  type LeadStatusChangedEvent,
  type MonitorRunFinishedEvent,
} from "./events/domain-events";

// Ports
export type {
  DiscoveryCursorRepository,
  LeadEventRepository,
  NewLeadEvent,
  LeadRepository,
  LeadStatistics,
  MonitorListFilters,
  MonitorRepository,
  MonitorRunChanges,
  MonitorRunRepository,
  MonitorValues,
  NewLead,
  ProjectRepository,
  ProviderCredentialRepository,
  Repositories,
  StatisticsRepository,
  UnitOfWork,
  WorkspaceAISettingsRepository,
  WorkspaceRepository,
} from "./interfaces/repositories";
export {
  noopLogger,
  systemClock,
  type Clock,
  type CredentialResolver,
  type DiscoveryQueue,
  type IntentScorer,
  type IntentScoringResult,
  type Logger,
  type MonitorRunJob,
  type MonitorRunTrigger,
  type ProviderLookup,
  type ProviderSearchJob,
  type AIResolver,
  type AIServiceFactory,
  type AIServices,
  type AISettings,
  type GeneratedReply,
  type ReplyContext,
  type ReplyGenerator,
  type ScoringContext,
  type SecretCipher,
} from "./interfaces/services";

// Use cases
export type { CoreDependencies } from "./use-cases/dependencies";
export {
  ABANDONED_RUN_MESSAGE,
  createDiscoveryService,
  type DiscoveryOptions,
  type DiscoveryService,
  type DiscoveryServiceDependencies,
  type ProviderSearchOutcome,
} from "./use-cases/discovery";
export {
  createLeadService,
  NO_AI_KEY_MESSAGE,
  type LeadService,
  type LeadServiceDependencies,
} from "./use-cases/leads";
export {
  createMonitorService,
  type MonitorService,
  type MonitorServiceDependencies,
} from "./use-cases/monitors";
export { createProjectService, type ProjectService } from "./use-cases/projects";
export {
  createCredentialResolver,
  createProviderCredentialService,
  credentialAad,
  type ProviderCredentialService,
  type ProviderCredentialServiceDependencies,
} from "./use-cases/provider-credentials";
export {
  createSchedulingService,
  type DispatchedRun,
  type DispatchResult,
  type SchedulingService,
  type SchedulingServiceDependencies,
  STALE_RUN_MINUTES,
} from "./use-cases/scheduling";
export { createStatisticsService, type StatisticsService } from "./use-cases/statistics";
export {
  createWorkspaceAIService,
  UNREADABLE_AI_KEY_MESSAGE,
  workspaceAIKeyAad,
  type WorkspaceAIDependencies,
  type WorkspaceAIService,
} from "./use-cases/workspace-ai";
export { createWorkspaceService, type WorkspaceService } from "./use-cases/workspaces";
