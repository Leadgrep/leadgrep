import type { SocialProvider } from "@leadgrep/types";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  BusinessValidationError,
  ConflictError,
  InvalidStateError,
  NotFoundError,
} from "../errors";
import type { DomainEvent } from "../events/domain-events";
import type { NewLead, Repositories } from "../interfaces/repositories";
import type { ProviderLookup, SecretCipher } from "../interfaces/services";
import {
  createInMemoryRepositories,
  createInMemoryStore,
  createInMemoryUnitOfWork,
  createRecordingDiscoveryQueue,
  createStaticAIResolver,
  type InMemoryStore,
} from "../testing";
import { createLeadService } from "./leads";
import { createMonitorService } from "./monitors";
import { createProjectService } from "./projects";
import {
  createCredentialResolver,
  createProviderCredentialService,
  credentialAad,
} from "./provider-credentials";
import { createSchedulingService } from "./scheduling";
import { createStatisticsService } from "./statistics";
import { createWorkspaceService } from "./workspaces";

const NOW = new Date("2026-12-04T10:00:00.000Z");
const OWNER = "11111111-1111-4111-8111-111111111111";

function provider(id: string, overrides: Partial<SocialProvider> = {}): SocialProvider {
  return {
    id,
    displayName: id.toUpperCase(),
    capabilities: { search: true, pagination: true, incrementalSync: true },
    requiresCredentials: false,
    validateCredentials: async () => ({ valid: true }),
    searchPosts: async () => ({ posts: [] }),
    ...overrides,
  };
}

function lookup(...providers: SocialProvider[]): ProviderLookup {
  return {
    find: (id) => providers.find((p) => p.id === id),
    list: () => providers,
  };
}

/** Reversible test cipher that enforces the AAD context like AES-GCM would. */
const testCipher: SecretCipher = {
  encrypt: (plaintext, context) => `enc(${context}):${Buffer.from(plaintext).toString("base64")}`,
  decrypt: (payload, context) => {
    const prefix = `enc(${context}):`;
    if (!payload.startsWith(prefix)) throw new Error("context mismatch");
    return Buffer.from(payload.slice(prefix.length), "base64").toString();
  },
};

let clockNow: Date;
const clock = { now: () => clockNow };
let store: InMemoryStore;
let repositories: Repositories;
let workspaceId: string;

beforeEach(async () => {
  clockNow = NOW;
  store = createInMemoryStore();
  repositories = createInMemoryRepositories(store, () => clockNow);
  workspaceId = (
    await createWorkspaceService({ repositories }).createWorkspace(OWNER, { name: "Acme" })
  ).id;
});

async function createProject(name = "Mailflow") {
  return createProjectService({ repositories }).createProject(workspaceId, {
    name,
    keywords: ["email"],
  });
}

describe("workspaces", () => {
  it("derives a unique slug from the name", async () => {
    const service = createWorkspaceService({ repositories });
    const second = await service.createWorkspace(OWNER, { name: "Acme" });
    const third = await service.createWorkspace(OWNER, { name: "Acme" });
    expect([store.workspaces.get(workspaceId)?.slug, second.slug, third.slug]).toEqual([
      "acme",
      "acme-2",
      "acme-3",
    ]);
    expect(store.memberships.filter((m) => m.userId === OWNER && m.role === "owner")).toHaveLength(
      3,
    );
  });

  it("rejects an explicit slug that is taken", async () => {
    await expect(
      createWorkspaceService({ repositories }).createWorkspace(OWNER, { name: "X", slug: "acme" }),
    ).rejects.toBeInstanceOf(ConflictError);
  });
});

describe("projects", () => {
  it("creates, updates, lists and deletes within a workspace", async () => {
    const service = createProjectService({ repositories });
    const project = await createProject();
    expect(project).toMatchObject({ name: "Mailflow", website: null, competitors: [] });

    const updated = await service.updateProject(workspaceId, project.id, {
      website: "mailflow.io",
    });
    expect(updated.website).toBe("https://mailflow.io");
    expect(updated.keywords).toEqual(["email"]);

    expect((await service.listProjects(workspaceId, { page: 1, pageSize: 10 })).total).toBe(1);
    await service.deleteProject(workspaceId, project.id);
    await expect(service.getProject(workspaceId, project.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("never exposes another workspace's project", async () => {
    const project = await createProject();
    const other = await createWorkspaceService({ repositories }).createWorkspace(OWNER, {
      name: "Other",
    });
    await expect(
      createProjectService({ repositories }).getProject(other.id, project.id),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      createProjectService({ repositories }).deleteProject(other.id, project.id),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("monitors", () => {
  const providers = lookup(
    provider("hackernews"),
    provider("reddit", { requiresCredentials: true }),
  );

  async function setup() {
    const project = await createProject();
    const queue = createRecordingDiscoveryQueue();
    const service = createMonitorService({ repositories, providers, queue, clock });
    const monitor = await service.createMonitor(workspaceId, {
      projectId: project.id,
      name: "Email tools",
      keywords: ["mailchimp alternative"],
      platforms: ["hackernews"],
      pollingIntervalMinutes: 60,
    });
    return { project, queue, service, monitor };
  }

  it("creates active monitors due immediately", async () => {
    const { monitor } = await setup();
    expect(monitor).toMatchObject({ isActive: true, pollingIntervalMinutes: 60, lastRunAt: null });
    expect(monitor.nextRunAt).toEqual(NOW);
  });

  it("requires an existing project and known providers", async () => {
    const { service, project } = await setup();
    await expect(
      service.createMonitor(workspaceId, {
        projectId: crypto.randomUUID(),
        name: "x",
        keywords: ["x"],
        platforms: ["hackernews"],
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      service.createMonitor(workspaceId, {
        projectId: project.id,
        name: "x",
        keywords: ["x"],
        platforms: ["myspace"],
      }),
    ).rejects.toBeInstanceOf(BusinessValidationError);
  });

  it("rejects updates that would leave no search terms", async () => {
    const { service, monitor } = await setup();
    await expect(
      service.updateMonitor(workspaceId, monitor.id, { keywords: [] }),
    ).rejects.toBeInstanceOf(BusinessValidationError);
    const withQuery = await service.updateMonitor(workspaceId, monitor.id, {
      keywords: [],
      booleanQuery: '"email tool" AND recommend',
    });
    expect(withQuery.keywords).toEqual([]);
  });

  it("pauses and resumes scheduling", async () => {
    const { service, monitor } = await setup();
    const paused = await service.pauseMonitor(workspaceId, monitor.id);
    expect(paused).toMatchObject({ isActive: false, nextRunAt: null });

    clockNow = new Date(NOW.getTime() + 3_600_000);
    const resumed = await service.resumeMonitor(workspaceId, monitor.id);
    expect(resumed).toMatchObject({ isActive: true, nextRunAt: clockNow });
  });

  it("reschedules from the last run when the interval changes", async () => {
    const { service, monitor } = await setup();
    store.monitors.set(monitor.id, {
      ...monitor,
      lastRunAt: NOW,
      nextRunAt: new Date(NOW.getTime() + 3_600_000),
    });
    const updated = await service.updateMonitor(workspaceId, monitor.id, {
      pollingIntervalMinutes: 1440,
    });
    expect(updated.nextRunAt).toEqual(new Date(NOW.getTime() + 1440 * 60_000));
  });

  it("queues manual runs and de-duplicates while one is pending", async () => {
    const { service, monitor, queue } = await setup();
    const first = await service.runMonitorNow(workspaceId, monitor.id);
    const second = await service.runMonitorNow(workspaceId, monitor.id);
    expect(first.deduplicated).toBe(false);
    expect(second).toEqual({ jobId: first.jobId, deduplicated: true });
    expect(queue.monitorRuns).toEqual([{ workspaceId, monitorId: monitor.id, trigger: "manual" }]);
  });

  it("queues a backfill run of 1 to 30 days", async () => {
    const { service, monitor, queue } = await setup();
    await expect(
      service.runMonitorNow(workspaceId, monitor.id, { backfillDays: 31 }),
    ).rejects.toThrow(/at most 30 days/);
    await expect(
      service.runMonitorNow(workspaceId, monitor.id, { backfillDays: 0 }),
    ).rejects.toThrow(/at least 1 day/);
    await service.runMonitorNow(workspaceId, monitor.id, { backfillDays: 30 });
    expect(queue.monitorRuns).toEqual([
      { workspaceId, monitorId: monitor.id, trigger: "manual", backfillDays: 30 },
    ]);
  });

  it("stores match keywords", async () => {
    const { service, monitor } = await setup();
    expect(monitor.matchKeywords).toEqual([]);
    const updated = await service.updateMonitor(workspaceId, monitor.id, {
      matchKeywords: [" CRM ", "crm"],
    });
    expect(updated.matchKeywords).toEqual(["CRM"]);
  });
});

describe("scheduling and dispatch", () => {
  async function setup(platforms: string[], credentials?: Record<string, string>) {
    const project = await createProject();
    const providers = lookup(
      provider("hackernews"),
      provider("reddit", { requiresCredentials: true }),
    );
    const queue = createRecordingDiscoveryQueue();
    const events: DomainEvent[] = [];
    // No provider validation here: the test simulates a provider removed after the monitor was created.
    const monitors = createMonitorService({ repositories, clock });
    const monitor = await monitors.createMonitor(workspaceId, {
      projectId: project.id,
      name: "M",
      keywords: ["crm"],
      platforms,
      pollingIntervalMinutes: 30,
    });
    const scheduling = createSchedulingService({
      repositories,
      queue,
      providers,
      credentials: {
        resolve: async (_ws, id) => (credentials?.[id] ? { apiKey: credentials[id] } : undefined),
      },
      clock,
      events: { publish: async (event) => void events.push(event) },
    });
    return { monitor, queue, scheduling, events };
  }

  it("enqueues due monitors once and advances nextRunAt", async () => {
    const { monitor, queue, scheduling } = await setup(["hackernews"]);
    expect(await scheduling.scheduleDueMonitors()).toEqual({ scheduled: 1, failed: 0 });
    expect(store.monitors.get(monitor.id)).toMatchObject({
      lastRunAt: NOW,
      nextRunAt: new Date(NOW.getTime() + 30 * 60_000),
    });
    // Not due again until the interval has passed.
    expect(await scheduling.scheduleDueMonitors()).toEqual({ scheduled: 0, failed: 0 });
    expect(queue.monitorRuns).toHaveLength(1);
  });

  it("does not schedule paused monitors", async () => {
    const { monitor, scheduling } = await setup(["hackernews"]);
    store.monitors.set(monitor.id, { ...store.monitors.get(monitor.id)!, isActive: false });
    expect(await scheduling.scheduleDueMonitors()).toEqual({ scheduled: 0, failed: 0 });
  });

  it("keeps the schedule when enqueueing fails so the next tick retries", async () => {
    const { monitor, scheduling, queue } = await setup(["hackernews"]);
    vi.spyOn(queue, "enqueueMonitorRun").mockRejectedValueOnce(new Error("redis down"));
    expect(await scheduling.scheduleDueMonitors()).toEqual({ scheduled: 0, failed: 1 });
    expect(store.monitors.get(monitor.id)?.nextRunAt).toEqual(NOW);
  });

  it("dispatches one provider search per platform and isolates unconfigured providers", async () => {
    const { monitor, queue, scheduling, events } = await setup(["hackernews", "reddit", "myspace"]);
    const result = await scheduling.dispatchMonitorRun({
      workspaceId,
      monitorId: monitor.id,
      trigger: "scheduled",
    });
    expect(result.status).toBe("dispatched");
    const runs = result.status === "dispatched" ? result.runs : [];
    expect(runs.map((r) => [r.provider, r.status])).toEqual([
      ["hackernews", "queued"],
      ["reddit", "failed"],
      ["myspace", "failed"],
    ]);
    expect(runs[1]?.reason).toMatch(/not configured/);
    expect(queue.providerSearches.map((job) => job.provider)).toEqual(["hackernews"]);
    expect(store.monitorRuns.size).toBe(3);
    expect(events.filter((e) => e.type === "monitor_run.finished")).toHaveLength(2);
  });

  it("dispatches credentialed providers when credentials resolve", async () => {
    const { monitor, queue, scheduling } = await setup(["reddit"], { reddit: "key" });
    await scheduling.dispatchMonitorRun({ workspaceId, monitorId: monitor.id, trigger: "manual" });
    expect(queue.providerSearches).toHaveLength(1);
    expect(store.monitors.get(monitor.id)?.lastRunAt).toEqual(NOW);
  });

  it("passes a backfill on to every provider search", async () => {
    const { monitor, queue, scheduling } = await setup(["hackernews"]);
    await scheduling.dispatchMonitorRun({
      workspaceId,
      monitorId: monitor.id,
      trigger: "manual",
      backfillDays: 14,
    });
    expect(queue.providerSearches[0]).toMatchObject({ provider: "hackernews", backfillDays: 14 });
  });

  it("fails runs that never finished", async () => {
    const { monitor, scheduling } = await setup(["hackernews"]);
    await scheduling.dispatchMonitorRun({ workspaceId, monitorId: monitor.id, trigger: "manual" });
    expect(await scheduling.failStaleRuns(60)).toBe(0);
    clockNow = new Date(NOW.getTime() + 61 * 60_000);
    expect(await scheduling.failStaleRuns(60)).toBe(1);
    expect([...store.monitorRuns.values()][0]).toMatchObject({
      status: "failed",
      errorMessage: "Run did not finish within 60 minutes",
    });
  });

  it("skips deleted and (for scheduled runs) paused monitors", async () => {
    const { monitor, scheduling } = await setup(["hackernews"]);
    store.monitors.set(monitor.id, { ...store.monitors.get(monitor.id)!, isActive: false });
    expect(
      await scheduling.dispatchMonitorRun({
        workspaceId,
        monitorId: monitor.id,
        trigger: "scheduled",
      }),
    ).toEqual({ status: "skipped", reason: "monitor_paused" });
    expect(
      (
        await scheduling.dispatchMonitorRun({
          workspaceId,
          monitorId: monitor.id,
          trigger: "manual",
        })
      ).status,
    ).toBe("dispatched");
    expect(
      await scheduling.dispatchMonitorRun({
        workspaceId,
        monitorId: crypto.randomUUID(),
        trigger: "manual",
      }),
    ).toEqual({ status: "skipped", reason: "monitor_not_found" });
  });
});

describe("leads", () => {
  async function seedLeads() {
    const project = await createProject();
    const base: Omit<NewLead, "externalId" | "intentScore" | "provider" | "content"> = {
      workspaceId,
      projectId: project.id,
      monitorId: null,
      monitorRunId: null,
      sourceUrl: "https://example.test",
      authorName: null,
      authorHandle: null,
      authorProfileUrl: null,
      title: null,
      publishedAt: null,
      intentCategory: null,
      intentReason: null,
      painPointSummary: null,
      buyingSignals: [],
      relevanceSummary: null,
      metadata: {},
    };
    const inserted = await repositories.leads.insertMany([
      {
        ...base,
        externalId: "1",
        provider: "hackernews",
        intentScore: 9,
        content: "Need a Mailchimp alternative",
      },
      { ...base, externalId: "2", provider: "reddit", intentScore: 4, content: "Email is hard" },
      {
        ...base,
        externalId: "3",
        provider: "hackernews",
        intentScore: null,
        content: "Random thoughts",
      },
    ]);
    return { project, inserted };
  }

  it("filters, searches and sorts the inbox from raw query values", async () => {
    await seedLeads();
    const service = createLeadService({
      repositories,
      unitOfWork: createInMemoryUnitOfWork(repositories),
    });
    const highIntent = await service.getLeadInbox(workspaceId, { minScore: "7", sort: "score" });
    expect(highIntent.items.map((l) => l.externalId)).toEqual(["1"]);

    const byProvider = await service.getLeadInbox(workspaceId, {
      providers: "hackernews",
      sort: "score",
    });
    expect(byProvider.items.map((l) => l.externalId)).toEqual(["1", "3"]);

    const searched = await service.getLeadInbox(workspaceId, { search: "mailchimp" });
    expect(searched.total).toBe(1);
  });

  it("records an event and publishes when the status changes, and ignores no-op changes", async () => {
    const { inserted } = await seedLeads();
    const published: DomainEvent[] = [];
    const service = createLeadService({
      repositories,
      unitOfWork: createInMemoryUnitOfWork(repositories),
      clock,
      events: { publish: async (event) => void published.push(event) },
    });
    const lead = inserted[0]!;

    const contacted = await service.updateLeadStatus(workspaceId, lead.id, "contacted", OWNER);
    expect(contacted.status).toBe("contacted");
    await service.updateLeadStatus(workspaceId, lead.id, "contacted", OWNER);

    const history = await service.getLeadHistory(workspaceId, lead.id);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      eventType: "status_changed",
      actorUserId: OWNER,
      metadata: { from: "new", to: "contacted" },
    });
    expect(published).toEqual([
      expect.objectContaining({ type: "lead.status_changed", from: "new", to: "contacted" }),
    ]);
  });

  it("allows restoring a dismissed lead and rejects unknown statuses", async () => {
    const { inserted } = await seedLeads();
    const service = createLeadService({
      repositories,
      unitOfWork: createInMemoryUnitOfWork(repositories),
    });
    const lead = inserted[0]!;
    await service.updateLeadStatus(workspaceId, lead.id, "dismissed", OWNER);
    expect((await service.updateLeadStatus(workspaceId, lead.id, "new", OWNER)).status).toBe("new");
    await expect(
      service.updateLeadStatus(workspaceId, lead.id, "archived" as never, OWNER),
    ).rejects.toThrow();
  });

  describe("generateReply", () => {
    const generated = { reply: "Have you tried Mailflow? Disclosure: I work on it.", model: "m-1" };

    it("drafts a reply from the lead and its project, stores it and records the event", async () => {
      const { project, inserted } = await seedLeads();
      const lead = inserted[0]!;
      await repositories.leads.updateStatus(workspaceId, lead.id, "contacted");
      const generateReply = vi.fn(async () => generated);
      const published: DomainEvent[] = [];
      const service = createLeadService({
        repositories,
        unitOfWork: createInMemoryUnitOfWork(repositories),
        clock,
        events: { publish: async (event) => void published.push(event) },
        ai: createStaticAIResolver({ replies: { generateReply } }),
      });
      expect(await service.canGenerateReplies(workspaceId)).toBe(true);

      const updated = await service.generateReply(workspaceId, lead.id, OWNER);

      expect(updated.suggestedReply).toBe(generated.reply);
      expect(updated.status).toBe("contacted");
      expect(generateReply).toHaveBeenCalledWith(expect.objectContaining({ name: project.name }), {
        provider: "hackernews",
        title: null,
        content: "Need a Mailchimp alternative",
        painPointSummary: null,
        relevanceSummary: null,
      });
      const history = await service.getLeadHistory(workspaceId, lead.id);
      expect(history).toEqual([
        expect.objectContaining({
          eventType: "reply_generated",
          actorUserId: OWNER,
          metadata: { model: "m-1", keySource: "server" },
        }),
      ]);
      expect(published).toEqual([
        expect.objectContaining({ type: "lead.reply_generated", leadId: lead.id, model: "m-1" }),
      ]);
    });

    it("uses the thread title for comments and replaces an earlier draft", async () => {
      const project = await createProject();
      const [comment] = await repositories.leads.insertMany([
        {
          workspaceId,
          projectId: project.id,
          monitorId: null,
          monitorRunId: null,
          provider: "hackernews",
          externalId: "c1",
          sourceUrl: "https://example.test/c1",
          authorName: null,
          authorHandle: null,
          authorProfileUrl: null,
          title: null,
          content: "We switched away from Mailchimp last year",
          publishedAt: null,
          intentScore: 6,
          intentCategory: "problem_aware",
          intentReason: null,
          painPointSummary: "Mailchimp pricing",
          buyingSignals: [],
          relevanceSummary: "Cheaper option",
          metadata: { storyTitle: "Ask HN: Email tools?" },
        },
      ]);
      const generateReply = vi
        .fn()
        .mockResolvedValueOnce({ reply: "first", model: "m" })
        .mockResolvedValueOnce({ reply: "second", model: "m" });
      const service = createLeadService({
        repositories,
        unitOfWork: createInMemoryUnitOfWork(repositories),
        ai: createStaticAIResolver({ replies: { generateReply } }),
      });

      await service.generateReply(workspaceId, comment!.id, OWNER);
      const second = await service.generateReply(workspaceId, comment!.id, OWNER);

      expect(second.suggestedReply).toBe("second");
      expect(generateReply.mock.calls[0]![1]).toMatchObject({
        title: "Ask HN: Email tools?",
        painPointSummary: "Mailchimp pricing",
        relevanceSummary: "Cheaper option",
      });
      expect(await service.getLeadHistory(workspaceId, comment!.id)).toHaveLength(2);
    });

    it("fails clearly without a generator, for unknown leads and on AI errors", async () => {
      const { inserted } = await seedLeads();
      const lead = inserted[0]!;
      const unconfigured = createLeadService({
        repositories,
        unitOfWork: createInMemoryUnitOfWork(repositories),
      });
      expect(await unconfigured.canGenerateReplies(workspaceId)).toBe(false);
      await expect(unconfigured.generateReply(workspaceId, lead.id, OWNER)).rejects.toBeInstanceOf(
        InvalidStateError,
      );

      const failing = createLeadService({
        repositories,
        unitOfWork: createInMemoryUnitOfWork(repositories),
        ai: createStaticAIResolver({
          replies: {
            generateReply: async () => {
              throw new Error("provider down");
            },
          },
        }),
      });
      await expect(failing.generateReply(workspaceId, lead.id, OWNER)).rejects.toThrow(
        "provider down",
      );
      expect((await failing.getLead(workspaceId, lead.id)).suggestedReply).toBeNull();
      expect(await failing.getLeadHistory(workspaceId, lead.id)).toEqual([]);

      const other = await createWorkspaceService({ repositories }).createWorkspace(OWNER, {
        name: "Other",
      });
      await expect(failing.generateReply(other.id, lead.id, OWNER)).rejects.toBeInstanceOf(
        NotFoundError,
      );
    });
  });

  it("does not let another workspace change a lead", async () => {
    const { inserted } = await seedLeads();
    const other = await createWorkspaceService({ repositories }).createWorkspace(OWNER, {
      name: "Other",
    });
    const service = createLeadService({
      repositories,
      unitOfWork: createInMemoryUnitOfWork(repositories),
    });
    await expect(
      service.updateLeadStatus(other.id, inserted[0]!.id, "won", OWNER),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("statistics", () => {
  it("computes zero-filled score distribution and timezone-aware 'today'", async () => {
    const project = await createProject();
    // Discovered at 2026-12-03T20:00Z = Dec 4, 01:30 in Asia/Kolkata (UTC+5:30), Dec 3 in UTC.
    clockNow = new Date("2026-12-03T20:00:00.000Z");
    await repositories.leads.insertMany([
      {
        workspaceId,
        projectId: project.id,
        monitorId: null,
        monitorRunId: null,
        provider: "hackernews",
        externalId: "a",
        sourceUrl: "https://x.test",
        authorName: null,
        authorHandle: null,
        authorProfileUrl: null,
        title: null,
        content: "c",
        publishedAt: null,
        intentScore: 8,
        intentCategory: "seeking_recommendation",
        intentReason: null,
        painPointSummary: null,
        buyingSignals: [],
        relevanceSummary: null,
        metadata: {},
      },
    ]);
    clockNow = NOW;
    const service = createStatisticsService({ repositories, clock });

    const kolkata = await service.getDiscoveryStatistics(workspaceId, { timezone: "Asia/Kolkata" });
    expect(kolkata).toMatchObject({
      totalLeads: 1,
      highIntentLeads: 1,
      leadsToday: 1,
      unscoredLeads: 0,
    });
    expect(kolkata.scoreDistribution).toHaveLength(10);
    expect(kolkata.scoreDistribution.find((entry) => entry.score === 8)?.count).toBe(1);

    const utc = await service.getDiscoveryStatistics(workspaceId, { timezone: "UTC" });
    expect(utc.leadsToday).toBe(0);
    // 14 zero-filled UTC days ending today; the lead was discovered on one of them.
    expect(utc.leadsByDay).toHaveLength(14);
    expect(utc.leadsByDay.at(-1)?.day).toBe(NOW.toISOString().slice(0, 10));
    expect(utc.leadsByDay.reduce((sum, day) => sum + day.count, 0)).toBe(1);
  });
});

describe("provider credentials", () => {
  const reddit = provider("reddit", {
    requiresCredentials: true,
    validateCredentials: vi.fn(async (creds) => ({ valid: creds.apiKey === "good-key" })),
  });
  const providers = lookup(provider("hackernews"), reddit);

  it("reports providers that have an installation-wide key", async () => {
    const service = createProviderCredentialService({
      repositories,
      providers,
      cipher: testCipher,
      serverCredentials: (id) =>
        id === "reddit"
          ? { apiKey: "server-key", configuration: { service: "example" } }
          : undefined,
    });
    const connections = await service.listConnections(workspaceId);
    expect(connections.find((c) => c.provider === "reddit")).toMatchObject({
      connected: false,
      serverConfigured: true,
      serverConfiguration: { service: "example" },
    });
    expect(connections.find((c) => c.provider === "hackernews")?.serverConfigured).toBe(false);
    expect(JSON.stringify(connections)).not.toContain("server-key");
  });

  it("encrypts secrets bound to workspace/provider and never returns them", async () => {
    const service = createProviderCredentialService({
      repositories,
      providers,
      cipher: testCipher,
      clock,
    });
    const summary = await service.connect(workspaceId, "reddit", {
      apiKey: "good-key",
      apiSecret: "s3cret",
      configuration: { userAgent: "leadgrep/0.1" },
    });
    expect(summary).toEqual({
      provider: "reddit",
      connected: true,
      account: null,
      accountConnected: false,
      serverConfigured: false,
      serverConfiguration: null,
      status: "unvalidated",
      lastValidatedAt: null,
      configuration: { userAgent: "leadgrep/0.1" },
    });
    expect(JSON.stringify(summary)).not.toContain("good-key");

    const stored = store.credentials.get(`${workspaceId}:reddit`)!;
    expect(stored.encryptedApiKey).not.toBe("good-key");
    expect(stored.encryptedApiKey).toContain(credentialAad(workspaceId, "reddit", "apiKey"));

    const connections = await service.listConnections(workspaceId);
    expect(connections.map((c) => [c.provider, c.connected])).toEqual([
      ["hackernews", false],
      ["reddit", true],
    ]);
  });

  it("validates against the provider and records the outcome", async () => {
    const service = createProviderCredentialService({
      repositories,
      providers,
      cipher: testCipher,
      clock,
    });
    await service.connect(workspaceId, "reddit", { apiKey: "bad-key", configuration: {} });
    expect(await service.validate(workspaceId, "reddit")).toEqual({ valid: false });
    expect(store.credentials.get(`${workspaceId}:reddit`)).toMatchObject({
      status: "invalid",
      lastValidatedAt: NOW,
    });

    await service.connect(workspaceId, "reddit", { apiKey: "good-key", configuration: {} });
    expect((await service.validate(workspaceId, "reddit")).valid).toBe(true);
    expect(store.credentials.get(`${workspaceId}:reddit`)?.status).toBe("valid");
  });

  it("hides unexpected validation errors behind a generic message", async () => {
    const failing = provider("reddit", {
      requiresCredentials: true,
      validateCredentials: async () => {
        throw new Error("socket hang up at 10.0.0.5 with token=abc");
      },
    });
    const service = createProviderCredentialService({
      repositories,
      providers: lookup(failing),
      cipher: testCipher,
      clock,
    });
    await service.connect(workspaceId, "reddit", { apiKey: "k", configuration: {} });
    const result = await service.validate(workspaceId, "reddit");
    expect(result.valid).toBe(false);
    expect(result.message).not.toContain("token=abc");
    expect(store.credentials.get(`${workspaceId}:reddit`)?.status).toBe("error");
  });

  it("refuses credentials for providers that need none, and unknown providers", async () => {
    const service = createProviderCredentialService({
      repositories,
      providers,
      cipher: testCipher,
      clock,
    });
    await expect(
      service.connect(workspaceId, "hackernews", { apiKey: "x", configuration: {} }),
    ).rejects.toBeInstanceOf(BusinessValidationError);
    await expect(
      service.connect(workspaceId, "nope", { apiKey: "x", configuration: {} }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("resolves workspace credentials first, then the deployment fallback", async () => {
    const service = createProviderCredentialService({
      repositories,
      providers,
      cipher: testCipher,
      clock,
    });
    const resolver = createCredentialResolver({
      repositories,
      cipher: testCipher,
      fallback: (id) => (id === "reddit" ? { apiKey: "env-key" } : undefined),
    });
    expect(await resolver.resolve(workspaceId, "reddit")).toEqual({ apiKey: "env-key" });
    await service.connect(workspaceId, "reddit", {
      apiKey: "ws-key",
      apiSecret: "ws-secret",
      configuration: {},
    });
    expect(await resolver.resolve(workspaceId, "reddit")).toEqual({
      apiKey: "ws-key",
      apiSecret: "ws-secret",
      configuration: {},
    });
    expect(await resolver.resolve(workspaceId, "x")).toBeUndefined();
  });

  describe("a shared account key (one key for several providers)", () => {
    const threads = provider("threads", {
      requiresCredentials: true,
      credentialAccount: "socialcrawl",
    });
    const x = provider("x", { requiresCredentials: true, credentialAccount: "socialcrawl" });
    const accountValidate = vi.fn(async (creds: { apiKey?: string }) => ({
      valid: creds.apiKey === "sc-key",
    }));
    const accountLookup: ProviderLookup = {
      ...lookup(provider("hackernews"), threads, x),
      findAccount: (id) =>
        id === "socialcrawl"
          ? { id, displayName: "SocialCrawl", validateCredentials: accountValidate }
          : undefined,
      listAccounts: () => [
        { id: "socialcrawl", displayName: "SocialCrawl", validateCredentials: accountValidate },
      ],
    };
    const accountService = () =>
      createProviderCredentialService({
        repositories,
        providers: accountLookup,
        cipher: testCipher,
        clock,
      });

    it("saves, validates and lists the account key without returning it", async () => {
      const service = accountService();
      expect((await service.listAccounts(workspaceId))[0]).toMatchObject({
        provider: "socialcrawl",
        connected: false,
      });
      await service.connect(workspaceId, "socialcrawl", { apiKey: "sc-key", configuration: {} });
      expect(await service.validate(workspaceId, "socialcrawl")).toEqual({ valid: true });
      expect(accountValidate).toHaveBeenCalledWith(expect.objectContaining({ apiKey: "sc-key" }));
      const accounts = await service.listAccounts(workspaceId);
      expect(accounts[0]).toMatchObject({
        provider: "socialcrawl",
        connected: true,
        status: "valid",
      });
      const connections = await service.listConnections(workspaceId);
      expect(connections.find((c) => c.provider === "threads")).toMatchObject({
        connected: false,
        account: "socialcrawl",
        accountConnected: true,
      });
      expect(connections.find((c) => c.provider === "hackernews")).toMatchObject({
        account: null,
        accountConnected: false,
      });
      expect(JSON.stringify([accounts, connections])).not.toContain("sc-key");

      await service.disconnect(workspaceId, "socialcrawl");
      expect(
        (await service.listConnections(workspaceId)).find((c) => c.provider === "threads"),
      ).toMatchObject({ accountConnected: false });
    });

    it("resolves a provider's own key, then the account key, then the deployment's", async () => {
      const service = accountService();
      const resolver = createCredentialResolver({
        repositories,
        cipher: testCipher,
        fallback: (id) => (id === "x" ? { apiKey: "env-key" } : undefined),
        accountOf: (id) => accountLookup.find(id)?.credentialAccount,
      });
      expect(await resolver.resolve(workspaceId, "x")).toEqual({ apiKey: "env-key" });
      await service.connect(workspaceId, "socialcrawl", { apiKey: "sc-key", configuration: {} });
      expect(await resolver.resolve(workspaceId, "x")).toEqual({
        apiKey: "sc-key",
        apiSecret: undefined,
        configuration: { service: "socialcrawl" },
      });
      expect((await resolver.resolve(workspaceId, "threads"))?.apiKey).toBe("sc-key");
      expect(await resolver.resolve(workspaceId, "hackernews")).toBeUndefined();
      await service.connect(workspaceId, "x", {
        apiKey: "tw-key",
        configuration: { service: "twexapi" },
      });
      expect(await resolver.resolve(workspaceId, "x")).toMatchObject({
        apiKey: "tw-key",
        configuration: { service: "twexapi" },
      });
    });
  });
});
