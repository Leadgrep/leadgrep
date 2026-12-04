/**
 * @leadgrep/core — framework-agnostic business logic.
 *
 * Phase 2 provides the ports (repository, provider, AI, queue and event interfaces) and
 * domain errors. Use cases built on these ports land in the next phase.
 */
export {
  BusinessValidationError,
  ConflictError,
  DomainError,
  InvalidStateError,
  isDomainError,
  NotFoundError,
  type DomainErrorCode,
} from "./errors";
export {
  createCompositeEventPublisher,
  noopEventPublisher,
  type DomainEvent,
  type EventPublisher,
  type LeadsDiscoveredEvent,
  type LeadStatusChangedEvent,
  type MonitorRunFinishedEvent,
} from "./events/domain-events";
export type {
  DiscoveryCursorRepository,
  LeadEventRepository,
  LeadRepository,
  MonitorListFilters,
  MonitorRepository,
  MonitorRunRepository,
  NewLead,
  ProjectRepository,
  ProviderCredentialRepository,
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
  type MonitorRunTrigger,
  type ProviderLookup,
  type ReplyGenerator,
  type ScoringContext,
} from "./interfaces/services";
