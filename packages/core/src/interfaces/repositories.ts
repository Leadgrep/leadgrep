import type {
  CreateMonitorInput,
  CreateProjectInput,
  UpdateMonitorInput,
  UpdateProjectInput,
} from "@leadgrep/validation";
import type {
  DiscoveryCursor,
  Id,
  JsonObject,
  Lead,
  LeadEvent,
  LeadEventType,
  LeadFilters,
  LeadSortField,
  LeadStatus,
  Monitor,
  MonitorRun,
  MonitorRunStatus,
  Page,
  PageRequest,
  Project,
  ProviderCredentialRecord,
  ProviderCredentialStatus,
  ProviderId,
  Workspace,
} from "@leadgrep/types";

/*
 * Persistence ports. Every method that reads or writes workspace data takes `workspaceId`
 * and must scope its query by it — implementations never trust ids alone.
 */

export interface WorkspaceRepository {
  /** Creates the workspace and its owner membership atomically. */
  createWithOwner(input: { name: string; slug: string; ownerId: Id }): Promise<Workspace>;
  findById(workspaceId: Id): Promise<Workspace | null>;
  update(workspaceId: Id, input: { name?: string; slug?: string }): Promise<Workspace | null>;
  isSlugTaken(slug: string): Promise<boolean>;
}

export interface ProjectRepository {
  create(workspaceId: Id, input: CreateProjectInput): Promise<Project>;
  findById(workspaceId: Id, projectId: Id): Promise<Project | null>;
  list(workspaceId: Id, page: PageRequest): Promise<Page<Project>>;
  update(workspaceId: Id, projectId: Id, input: UpdateProjectInput): Promise<Project | null>;
  /** Returns false when nothing was deleted. */
  delete(workspaceId: Id, projectId: Id): Promise<boolean>;
}

export interface MonitorListFilters {
  projectId?: Id;
  isActive?: boolean;
}

export interface MonitorRepository {
  create(workspaceId: Id, input: CreateMonitorInput & { nextRunAt: Date | null }): Promise<Monitor>;
  findById(workspaceId: Id, monitorId: Id): Promise<Monitor | null>;
  list(workspaceId: Id, filters: MonitorListFilters, page: PageRequest): Promise<Page<Monitor>>;
  update(
    workspaceId: Id,
    monitorId: Id,
    input: UpdateMonitorInput & { nextRunAt?: Date | null },
  ): Promise<Monitor | null>;
  delete(workspaceId: Id, monitorId: Id): Promise<boolean>;
  /** Active monitors with `nextRunAt <= now`, across all workspaces (used by the scheduler). */
  findDue(now: Date, limit: number): Promise<Monitor[]>;
  recordRunScheduled(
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

export interface LeadEventRepository {
  record(event: {
    leadId: Id;
    workspaceId: Id;
    actorUserId: Id | null;
    eventType: LeadEventType;
    metadata?: JsonObject;
  }): Promise<LeadEvent>;
  listForLead(workspaceId: Id, leadId: Id): Promise<LeadEvent[]>;
}

export interface MonitorRunRepository {
  create(run: {
    monitorId: Id;
    workspaceId: Id;
    provider: ProviderId;
    status?: MonitorRunStatus;
  }): Promise<MonitorRun>;
  update(
    runId: Id,
    changes: Partial<
      Pick<
        MonitorRun,
        | "status"
        | "completedAt"
        | "postsFetched"
        | "postsFiltered"
        | "leadsCreated"
        | "errorMessage"
        | "metadata"
      >
    >,
  ): Promise<MonitorRun | null>;
  list(workspaceId: Id, filters: { monitorId?: Id }, page: PageRequest): Promise<Page<MonitorRun>>;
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
  /** Values must already be encrypted. */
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
