import type {
  AIProviderId,
  DiscoveryCursor,
  Id,
  JsonObject,
  Lead,
  LeadEvent,
  LeadEventType,
  LeadFilters,
  LeadSortField,
  DailyLeadCount,
  LeadStatisticsQuery,
  LeadStatus,
  Monitor,
  MonitorRun,
  MonitorRunStatus,
  MonitorRunWithMonitor,
  Page,
  PageRequest,
  Project,
  ProviderCredentialRecord,
  ProviderCredentialStatus,
  ProviderId,
  Workspace,
  WorkspaceAISettingsRecord,
} from "@leadgrep/types";
import type { CreateProjectData, UpdateProjectData } from "@leadgrep/validation";

/*
 * Persistence ports. Every method that reads or writes workspace data takes `workspaceId`
 * and must scope its query by it: implementations never trust ids alone.
 */

export interface WorkspaceRepository {
  /** Creates the workspace and its owner membership atomically. */
  createWithOwner(input: { name: string; slug: string; ownerId: Id }): Promise<Workspace>;
  findById(workspaceId: Id): Promise<Workspace | null>;
  update(workspaceId: Id, input: { name?: string; slug?: string }): Promise<Workspace | null>;
  isSlugTaken(slug: string): Promise<boolean>;
}

export interface ProjectRepository {
  create(workspaceId: Id, input: CreateProjectData): Promise<Project>;
  findById(workspaceId: Id, projectId: Id): Promise<Project | null>;
  list(workspaceId: Id, page: PageRequest): Promise<Page<Project>>;
  update(workspaceId: Id, projectId: Id, input: UpdateProjectData): Promise<Project | null>;
  /** Returns false when nothing was deleted. */
  delete(workspaceId: Id, projectId: Id): Promise<boolean>;
}

/** Fields stored for a monitor (scheduling fields are computed by core). */
export interface MonitorValues {
  projectId: Id;
  name: string;
  description: string | null;
  keywords: string[];
  excludedKeywords: string[];
  matchKeywords: string[];
  booleanQuery: string | null;
  platforms: ProviderId[];
  pollingIntervalMinutes: Monitor["pollingIntervalMinutes"];
  isActive: boolean;
  nextRunAt: Date | null;
}

export interface MonitorListFilters {
  projectId?: Id;
  isActive?: boolean;
}

export interface MonitorRepository {
  create(workspaceId: Id, values: MonitorValues): Promise<Monitor>;
  findById(workspaceId: Id, monitorId: Id): Promise<Monitor | null>;
  list(workspaceId: Id, filters: MonitorListFilters, page: PageRequest): Promise<Page<Monitor>>;
  update(
    workspaceId: Id,
    monitorId: Id,
    changes: Partial<Omit<MonitorValues, "projectId">>,
  ): Promise<Monitor | null>;
  delete(workspaceId: Id, monitorId: Id): Promise<boolean>;
  /** Active monitors with `nextRunAt <= now`, across all workspaces (used by the scheduler). */
  findDue(now: Date, limit: number): Promise<Monitor[]>;
  /** Records that a run was dispatched and when the next one is due. */
  recordRunScheduled(
    workspaceId: Id,
    monitorId: Id,
    schedule: { lastRunAt: Date; nextRunAt: Date | null },
  ): Promise<void>;
  countActive(workspaceId: Id): Promise<number>;
}

/** Data needed to insert a lead; defaults (status, timestamps) are applied by the repository. */
export interface NewLead {
  workspaceId: Id;
  projectId: Id;
  monitorId: Id | null;
  monitorRunId: Id | null;
  provider: ProviderId;
  externalId: string;
  sourceUrl: string;
  authorName: string | null;
  authorHandle: string | null;
  authorProfileUrl: string | null;
  title: string | null;
  content: string;
  publishedAt: Date | null;
  intentScore: number | null;
  intentCategory: Lead["intentCategory"];
  intentReason: string | null;
  painPointSummary: string | null;
  buyingSignals: string[];
  relevanceSummary: string | null;
  metadata: JsonObject;
}

export interface LeadRepository {
  /**
   * Inserts leads, silently skipping items already stored for the same
   * (project, provider, externalId). Returns only the newly inserted leads.
   */
  insertMany(leads: NewLead[]): Promise<Lead[]>;
  /** Which of `externalIds` already exist as leads in the project (lets the pipeline skip re-scoring). */
  findExistingExternalIds(
    projectId: Id,
    provider: ProviderId,
    externalIds: string[],
  ): Promise<Set<string>>;
  findById(workspaceId: Id, leadId: Id): Promise<Lead | null>;
  list(
    workspaceId: Id,
    filters: LeadFilters,
    sort: LeadSortField,
    page: PageRequest,
  ): Promise<Page<Lead>>;
  updateStatus(workspaceId: Id, leadId: Id, status: LeadStatus): Promise<Lead | null>;
  setSuggestedReply(workspaceId: Id, leadId: Id, reply: string): Promise<Lead | null>;
}

export interface NewLeadEvent {
  leadId: Id;
  workspaceId: Id;
  actorUserId: Id | null;
  eventType: LeadEventType;
  metadata?: JsonObject;
}

export interface LeadEventRepository {
  record(event: NewLeadEvent): Promise<LeadEvent>;
  /** Records several events in one write (e.g. a "created" event per lead of a run). */
  recordMany(events: NewLeadEvent[]): Promise<LeadEvent[]>;
  listForLead(workspaceId: Id, leadId: Id): Promise<LeadEvent[]>;
}

export type MonitorRunChanges = Partial<
  Pick<
    MonitorRun,
    | "status"
    | "startedAt"
    | "completedAt"
    | "postsFetched"
    | "postsFiltered"
    | "leadsCreated"
    | "errorMessage"
    | "metadata"
  >
>;

export interface MonitorRunRepository {
  create(run: {
    monitorId: Id;
    workspaceId: Id;
    provider: ProviderId;
    status?: MonitorRunStatus;
    errorMessage?: string | null;
    completedAt?: Date | null;
  }): Promise<MonitorRun>;
  findById(workspaceId: Id, runId: Id): Promise<MonitorRun | null>;
  update(workspaceId: Id, runId: Id, changes: MonitorRunChanges): Promise<MonitorRun | null>;
  list(workspaceId: Id, filters: { monitorId?: Id }, page: PageRequest): Promise<Page<MonitorRun>>;
  /**
   * System maintenance (all workspaces): marks runs still queued/running that started before
   * `startedBefore` as failed. Returns the number of runs changed.
   */
  failStale(startedBefore: Date, errorMessage: string, completedAt: Date): Promise<number>;
}

export interface DiscoveryCursorRepository {
  get(monitorId: Id, provider: ProviderId): Promise<DiscoveryCursor | null>;
  upsert(
    monitorId: Id,
    provider: ProviderId,
    values: { cursor: string | null; lastSeenAt: Date | null },
  ): Promise<void>;
}

export interface ProviderCredentialRepository {
  find(workspaceId: Id, provider: ProviderId): Promise<ProviderCredentialRecord | null>;
  listForWorkspace(workspaceId: Id): Promise<ProviderCredentialRecord[]>;
  /** Values must already be encrypted. Resets validation status to `unvalidated`. */
  upsert(record: {
    workspaceId: Id;
    provider: ProviderId;
    encryptedApiKey: string;
    encryptedApiSecret: string | null;
    configuration: JsonObject;
  }): Promise<ProviderCredentialRecord>;
  updateValidation(
    workspaceId: Id,
    provider: ProviderId,
    result: { status: ProviderCredentialStatus; error: string | null; validatedAt: Date },
  ): Promise<void>;
  delete(workspaceId: Id, provider: ProviderId): Promise<boolean>;
}

/** At most one AI key per workspace. */
export interface WorkspaceAISettingsRepository {
  find(workspaceId: Id): Promise<WorkspaceAISettingsRecord | null>;
  /** Creates or replaces the workspace's AI key. `encryptedApiKey` must already be encrypted. */
  upsert(record: {
    workspaceId: Id;
    provider: AIProviderId;
    model: string | null;
    encryptedApiKey: string;
    verifiedAt: Date;
  }): Promise<WorkspaceAISettingsRecord>;
  delete(workspaceId: Id): Promise<boolean>;
}

export interface LeadStatistics {
  totalLeads: number;
  highIntentLeads: number;
  leadsToday: number;
  unscoredLeads: number;
  leadsByProvider: { provider: ProviderId; count: number }[];
  leadsByStatus: { status: LeadStatus; count: number }[];
  /** Counts per scored value; scores with no leads may be omitted. */
  scoreCounts: { score: number; count: number }[];
  /** Per UTC day since `trendStart`; days with no leads may be omitted. */
  dailyCounts: DailyLeadCount[];
}

export interface StatisticsRepository {
  getLeadStatistics(workspaceId: Id, query: LeadStatisticsQuery): Promise<LeadStatistics>;
  getRecentRuns(workspaceId: Id, limit: number): Promise<MonitorRunWithMonitor[]>;
}

/** All persistence ports, bound to one connection or transaction. */
export interface Repositories {
  workspaces: WorkspaceRepository;
  projects: ProjectRepository;
  monitors: MonitorRepository;
  monitorRuns: MonitorRunRepository;
  discoveryCursors: DiscoveryCursorRepository;
  leads: LeadRepository;
  leadEvents: LeadEventRepository;
  providerCredentials: ProviderCredentialRepository;
  workspaceAISettings: WorkspaceAISettingsRepository;
  statistics: StatisticsRepository;
}

/** Runs work atomically: everything done through the given repositories commits or rolls back together. */
export interface UnitOfWork {
  transaction<T>(work: (repositories: Repositories) => Promise<T>): Promise<T>;
}
