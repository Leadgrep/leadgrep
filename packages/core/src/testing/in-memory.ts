import {
  HIGH_INTENT_THRESHOLD,
  type DiscoveryCursor,
  type Lead,
  type LeadEvent,
  type Monitor,
  type MonitorRun,
  type Page,
  type PageRequest,
  type Project,
  type ProviderCredentialRecord,
  type Workspace,
  type WorkspaceAISettingsRecord,
} from "@leadgrep/types";
import type { Repositories, UnitOfWork } from "../interfaces/repositories";
import type { DiscoveryQueue, MonitorRunJob, ProviderSearchJob } from "../interfaces/services";

/*
 * In-memory implementations of the core ports for unit tests (here, in apps and in other
 * distributions). Behaviour mirrors the PostgreSQL repositories closely enough for use-case
 * tests; it is NOT a production store.
 */

function paginate<T>(items: T[], page: PageRequest): Page<T> {
  const start = (page.page - 1) * page.pageSize;
  return {
    items: items.slice(start, start + page.pageSize),
    page: page.page,
    pageSize: page.pageSize,
    total: items.length,
    totalPages: Math.max(1, Math.ceil(items.length / page.pageSize)),
  };
}

const byNewest = <T extends { createdAt: Date }>(a: T, b: T) =>
  b.createdAt.getTime() - a.createdAt.getTime();

export interface InMemoryStore {
  workspaces: Map<string, Workspace>;
  memberships: { workspaceId: string; userId: string; role: "owner" | "admin" | "member" }[];
  projects: Map<string, Project>;
  monitors: Map<string, Monitor>;
  monitorRuns: Map<string, MonitorRun>;
  cursors: Map<string, DiscoveryCursor>;
  leads: Map<string, Lead>;
  leadEvents: LeadEvent[];
  credentials: Map<string, ProviderCredentialRecord>;
  aiSettings: Map<string, WorkspaceAISettingsRecord>;
}

export function createInMemoryStore(): InMemoryStore {
  return {
    workspaces: new Map(),
    memberships: [],
    projects: new Map(),
    monitors: new Map(),
    monitorRuns: new Map(),
    cursors: new Map(),
    leads: new Map(),
    leadEvents: [],
    credentials: new Map(),
    aiSettings: new Map(),
  };
}

export function createInMemoryRepositories(
  store: InMemoryStore = createInMemoryStore(),
  now: () => Date = () => new Date(),
): Repositories {
  const id = () => crypto.randomUUID();
  const inWorkspace = <T extends { workspaceId: string }>(
    item: T | undefined,
    workspaceId: string,
  ) => (item && item.workspaceId === workspaceId ? item : null);

  return {
    workspaces: {
      async createWithOwner({ name, slug, ownerId }) {
        const workspace: Workspace = {
          id: id(),
          name,
          slug,
          ownerId,
          createdAt: now(),
          updatedAt: now(),
        };
        store.workspaces.set(workspace.id, workspace);
        store.memberships.push({ workspaceId: workspace.id, userId: ownerId, role: "owner" });
        return workspace;
      },
      async findById(workspaceId) {
        return store.workspaces.get(workspaceId) ?? null;
      },
      async update(workspaceId, input) {
        const current = store.workspaces.get(workspaceId);
        if (!current) return null;
        const updated = { ...current, ...input, updatedAt: now() };
        store.workspaces.set(workspaceId, updated);
        return updated;
      },
      async isSlugTaken(slug) {
        return [...store.workspaces.values()].some((workspace) => workspace.slug === slug);
      },
    },

    projects: {
      async create(workspaceId, input) {
        const project: Project = {
          id: id(),
          workspaceId,
          ...input,
          createdAt: now(),
          updatedAt: now(),
        };
        store.projects.set(project.id, project);
        return project;
      },
      async findById(workspaceId, projectId) {
        return inWorkspace(store.projects.get(projectId), workspaceId);
      },
      async list(workspaceId, page) {
        return paginate(
          [...store.projects.values()].filter((p) => p.workspaceId === workspaceId).sort(byNewest),
          page,
        );
      },
      async update(workspaceId, projectId, input) {
        const current = inWorkspace(store.projects.get(projectId), workspaceId);
        if (!current) return null;
        const updated = { ...current, ...input, updatedAt: now() } as Project;
        store.projects.set(projectId, updated);
        return updated;
      },
      async delete(workspaceId, projectId) {
        if (!inWorkspace(store.projects.get(projectId), workspaceId)) return false;
        store.projects.delete(projectId);
        for (const [monitorId, monitor] of store.monitors) {
          if (monitor.projectId === projectId) store.monitors.delete(monitorId);
        }
        for (const [leadId, lead] of store.leads) {
          if (lead.projectId === projectId) store.leads.delete(leadId);
        }
        return true;
      },
    },

    monitors: {
      async create(workspaceId, values) {
        const monitor: Monitor = {
          id: id(),
          workspaceId,
          ...values,
          lastRunAt: null,
          createdAt: now(),
          updatedAt: now(),
        };
        store.monitors.set(monitor.id, monitor);
        return monitor;
      },
      async findById(workspaceId, monitorId) {
        return inWorkspace(store.monitors.get(monitorId), workspaceId);
      },
      async list(workspaceId, filters, page) {
        return paginate(
          [...store.monitors.values()]
            .filter(
              (m) =>
                m.workspaceId === workspaceId &&
                (filters.projectId === undefined || m.projectId === filters.projectId) &&
                (filters.isActive === undefined || m.isActive === filters.isActive),
            )
            .sort(byNewest),
          page,
        );
      },
      async update(workspaceId, monitorId, changes) {
        const current = inWorkspace(store.monitors.get(monitorId), workspaceId);
        if (!current) return null;
        const updated = { ...current, ...changes, updatedAt: now() };
        store.monitors.set(monitorId, updated);
        return updated;
      },
      async delete(workspaceId, monitorId) {
        if (!inWorkspace(store.monitors.get(monitorId), workspaceId)) return false;
        store.monitors.delete(monitorId);
        for (const lead of store.leads.values()) {
          if (lead.monitorId === monitorId) lead.monitorId = null;
        }
        return true;
      },
      async findDue(at, limit) {
        return [...store.monitors.values()]
          .filter((m) => m.isActive && m.nextRunAt && m.nextRunAt.getTime() <= at.getTime())
          .sort((a, b) => (a.nextRunAt?.getTime() ?? 0) - (b.nextRunAt?.getTime() ?? 0))
          .slice(0, limit);
      },
      async recordRunScheduled(workspaceId, monitorId, schedule) {
        const current = inWorkspace(store.monitors.get(monitorId), workspaceId);
        if (current) store.monitors.set(monitorId, { ...current, ...schedule });
      },
      async countActive(workspaceId) {
        return [...store.monitors.values()].filter(
          (m) => m.workspaceId === workspaceId && m.isActive,
        ).length;
      },
    },

    monitorRuns: {
      async create(run) {
        const created: MonitorRun = {
          id: id(),
          monitorId: run.monitorId,
          workspaceId: run.workspaceId,
          provider: run.provider,
          status: run.status ?? "queued",
          startedAt: now(),
          completedAt: run.completedAt ?? null,
          postsFetched: 0,
          postsFiltered: 0,
          leadsCreated: 0,
          errorMessage: run.errorMessage ?? null,
          metadata: {},
        };
        store.monitorRuns.set(created.id, created);
        return created;
      },
      async findById(workspaceId, runId) {
        return inWorkspace(store.monitorRuns.get(runId), workspaceId);
      },
      async update(workspaceId, runId, changes) {
        const current = inWorkspace(store.monitorRuns.get(runId), workspaceId);
        if (!current) return null;
        const updated = { ...current, ...changes };
        store.monitorRuns.set(runId, updated);
        return updated;
      },
      async list(workspaceId, filters, page) {
        return paginate(
          [...store.monitorRuns.values()]
            .filter(
              (r) =>
                r.workspaceId === workspaceId &&
                (filters.monitorId === undefined || r.monitorId === filters.monitorId),
            )
            .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime()),
          page,
        );
      },
      async failStale(startedBefore, errorMessage, completedAt) {
        let changed = 0;
        for (const run of store.monitorRuns.values()) {
          if (
            (run.status === "queued" || run.status === "running") &&
            run.startedAt.getTime() < startedBefore.getTime()
          ) {
            Object.assign(run, { status: "failed", errorMessage, completedAt });
            changed += 1;
          }
        }
        return changed;
      },
    },

    discoveryCursors: {
      async get(monitorId, provider) {
        return store.cursors.get(`${monitorId}:${provider}`) ?? null;
      },
      async upsert(monitorId, provider, values) {
        const key = `${monitorId}:${provider}`;
        store.cursors.set(key, {
          id: store.cursors.get(key)?.id ?? id(),
          monitorId,
          provider,
          ...values,
          updatedAt: now(),
        });
      },
    },

    leads: {
      async insertMany(newLeads) {
        const inserted: Lead[] = [];
        for (const values of newLeads) {
          const duplicate = [...store.leads.values()].some(
            (lead) =>
              lead.projectId === values.projectId &&
              lead.provider === values.provider &&
              lead.externalId === values.externalId,
          );
          if (duplicate) continue;
          const lead: Lead = {
            id: id(),
            ...values,
            discoveredAt: now(),
            suggestedReply: null,
            status: "new",
            createdAt: now(),
            updatedAt: now(),
          };
          store.leads.set(lead.id, lead);
          inserted.push(lead);
        }
        return inserted;
      },
      async findExistingExternalIds(projectId, provider, externalIds) {
        const wanted = new Set(externalIds);
        return new Set(
          [...store.leads.values()]
            .filter(
              (l) =>
                l.projectId === projectId && l.provider === provider && wanted.has(l.externalId),
            )
            .map((l) => l.externalId),
        );
      },
      async findById(workspaceId, leadId) {
        return inWorkspace(store.leads.get(leadId), workspaceId);
      },
      async list(workspaceId, filters, sort, page) {
        const search = filters.search?.toLowerCase();
        const items = [...store.leads.values()].filter(
          (lead) =>
            lead.workspaceId === workspaceId &&
            (!filters.providers || filters.providers.includes(lead.provider)) &&
            (!filters.statuses || filters.statuses.includes(lead.status)) &&
            (!filters.projectId || lead.projectId === filters.projectId) &&
            (!filters.monitorId || lead.monitorId === filters.monitorId) &&
            (!filters.runId || lead.monitorRunId === filters.runId) &&
            (filters.minScore === undefined || (lead.intentScore ?? 0) >= filters.minScore) &&
            (filters.maxScore === undefined ||
              (lead.intentScore !== null && lead.intentScore <= filters.maxScore)) &&
            (!search ||
              [lead.title, lead.content, lead.authorName, lead.authorHandle].some((field) =>
                field?.toLowerCase().includes(search),
              )),
        );
        const time = (date: Date | null) => date?.getTime() ?? -Infinity;
        items.sort((a, b) => {
          if (sort === "score") {
            return (
              (b.intentScore ?? -1) - (a.intentScore ?? -1) ||
              time(b.discoveredAt) - time(a.discoveredAt)
            );
          }
          if (sort === "published") return time(b.publishedAt) - time(a.publishedAt);
          return time(b.discoveredAt) - time(a.discoveredAt);
        });
        return paginate(items, page);
      },
      async updateStatus(workspaceId, leadId, status) {
        const current = inWorkspace(store.leads.get(leadId), workspaceId);
        if (!current) return null;
        const updated = { ...current, status, updatedAt: now() };
        store.leads.set(leadId, updated);
        return updated;
      },
      async setSuggestedReply(workspaceId, leadId, reply) {
        const current = inWorkspace(store.leads.get(leadId), workspaceId);
        if (!current) return null;
        const updated = { ...current, suggestedReply: reply, updatedAt: now() };
        store.leads.set(leadId, updated);
        return updated;
      },
    },

    leadEvents: {
      async record(event) {
        const created: LeadEvent = {
          id: id(),
          ...event,
          metadata: event.metadata ?? {},
          createdAt: now(),
        };
        store.leadEvents.push(created);
        return created;
      },
      async recordMany(events) {
        return events.map((event) => {
          const created: LeadEvent = {
            id: id(),
            ...event,
            metadata: event.metadata ?? {},
            createdAt: now(),
          };
          store.leadEvents.push(created);
          return created;
        });
      },
      async listForLead(workspaceId, leadId) {
        return store.leadEvents.filter((e) => e.workspaceId === workspaceId && e.leadId === leadId);
      },
    },

    providerCredentials: {
      async find(workspaceId, provider) {
        return store.credentials.get(`${workspaceId}:${provider}`) ?? null;
      },
      async listForWorkspace(workspaceId) {
        return [...store.credentials.values()].filter((c) => c.workspaceId === workspaceId);
      },
      async upsert(record) {
        const key = `${record.workspaceId}:${record.provider}`;
        const existing = store.credentials.get(key);
        const saved: ProviderCredentialRecord = {
          id: existing?.id ?? id(),
          ...record,
          status: "unvalidated",
          lastValidatedAt: null,
          lastValidationError: null,
          createdAt: existing?.createdAt ?? now(),
          updatedAt: now(),
        };
        store.credentials.set(key, saved);
        return saved;
      },
      async updateValidation(workspaceId, provider, result) {
        const key = `${workspaceId}:${provider}`;
        const current = store.credentials.get(key);
        if (!current) return;
        store.credentials.set(key, {
          ...current,
          status: result.status,
          lastValidationError: result.error,
          lastValidatedAt: result.validatedAt,
        });
      },
      async delete(workspaceId, provider) {
        return store.credentials.delete(`${workspaceId}:${provider}`);
      },
    },

    workspaceAISettings: {
      async find(workspaceId) {
        return store.aiSettings.get(workspaceId) ?? null;
      },
      async upsert(record) {
        const existing = store.aiSettings.get(record.workspaceId);
        const saved: WorkspaceAISettingsRecord = {
          id: existing?.id ?? id(),
          ...record,
          createdAt: existing?.createdAt ?? now(),
          updatedAt: now(),
        };
        store.aiSettings.set(record.workspaceId, saved);
        return saved;
      },
      async delete(workspaceId) {
        return store.aiSettings.delete(workspaceId);
      },
    },

    statistics: {
      async getLeadStatistics(workspaceId, query) {
        const leads = [...store.leads.values()].filter((l) => l.workspaceId === workspaceId);
        const countBy = <K extends string | number>(keyOf: (lead: Lead) => K | null) => {
          const counts = new Map<K, number>();
          for (const lead of leads) {
            const key = keyOf(lead);
            if (key !== null) counts.set(key, (counts.get(key) ?? 0) + 1);
          }
          return counts;
        };
        return {
          totalLeads: leads.length,
          highIntentLeads: leads.filter(
            (l) => (l.intentScore ?? 0) >= (query.highIntentThreshold ?? HIGH_INTENT_THRESHOLD),
          ).length,
          leadsToday: leads.filter((l) => l.discoveredAt.getTime() >= query.todayStart.getTime())
            .length,
          unscoredLeads: leads.filter((l) => l.intentScore === null).length,
          leadsByProvider: [...countBy((l) => l.provider)].map(([provider, count]) => ({
            provider,
            count,
          })),
          leadsByStatus: [...countBy((l) => l.status)].map(([status, count]) => ({
            status,
            count,
          })),
          scoreCounts: [...countBy((l) => l.intentScore)].map(([score, count]) => ({
            score,
            count,
          })),
          dailyCounts: [
            ...countBy((l) =>
              l.discoveredAt.getTime() >= query.trendStart.getTime()
                ? l.discoveredAt.toISOString().slice(0, 10)
                : null,
            ),
          ].map(([day, count]) => ({
            day,
            count,
            highIntent: leads.filter(
              (l) =>
                l.discoveredAt.toISOString().slice(0, 10) === day &&
                (l.intentScore ?? 0) >= (query.highIntentThreshold ?? HIGH_INTENT_THRESHOLD),
            ).length,
          })),
        };
      },
      async getRecentRuns(workspaceId, limit) {
        return [...store.monitorRuns.values()]
          .filter((r) => r.workspaceId === workspaceId)
          .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())
          .slice(0, limit)
          .map((run) => ({ ...run, monitorName: store.monitors.get(run.monitorId)?.name ?? "" }));
      },
    },
  };
}

/** Runs work directly against the in-memory repositories (no rollback). */
export function createInMemoryUnitOfWork(repositories: Repositories): UnitOfWork {
  return { transaction: (work) => work(repositories) };
}

/** Records enqueued jobs; de-duplicates monitor runs like the BullMQ implementation. */
export function createRecordingDiscoveryQueue(): DiscoveryQueue & {
  monitorRuns: MonitorRunJob[];
  providerSearches: ProviderSearchJob[];
  /** Simulates the pending run finishing so the monitor can be queued again. */
  completeMonitorRun(monitorId: string): void;
} {
  const pending = new Map<string, string>();
  const queue = {
    monitorRuns: [] as MonitorRunJob[],
    providerSearches: [] as ProviderSearchJob[],
    async enqueueMonitorRun(job: MonitorRunJob) {
      const existing = pending.get(job.monitorId);
      if (existing) return { jobId: existing, deduplicated: true };
      const jobId = `monitor-run-${queue.monitorRuns.length + 1}`;
      pending.set(job.monitorId, jobId);
      queue.monitorRuns.push(job);
      return { jobId, deduplicated: false };
    },
    async enqueueProviderSearch(job: ProviderSearchJob) {
      queue.providerSearches.push(job);
      return { jobId: `provider-search-${queue.providerSearches.length}` };
    },
    completeMonitorRun(monitorId: string) {
      pending.delete(monitorId);
    },
  };
  return queue;
}
