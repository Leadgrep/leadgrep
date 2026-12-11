import {
  ConflictError,
  createLeadService,
  createMonitorService,
  createProjectService,
  createProviderCredentialService,
  createSchedulingService,
  createStatisticsService,
  createWorkspaceService,
  NotFoundError,
  type NewLead,
  type Repositories,
  type SecretCipher,
} from "@leadgrep/core";
import { createRecordingDiscoveryQueue } from "@leadgrep/core/testing";
import type { SocialProvider } from "@leadgrep/types";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { users } from "../schema/auth";
import { workspaces } from "../schema/workspaces";
import { createTestDatabase, type TestDatabase } from "../testing";
import { createRepositories, createUnitOfWork } from "./index";

const cipher: SecretCipher = {
  encrypt: (plaintext, context) => `enc(${context}):${Buffer.from(plaintext).toString("base64")}`,
  decrypt: (payload, context) => {
    const prefix = `enc(${context}):`;
    if (!payload.startsWith(prefix)) throw new Error("context mismatch");
    return Buffer.from(payload.slice(prefix.length), "base64").toString();
  },
};

const hackernews: SocialProvider = {
  id: "hackernews",
  displayName: "Hacker News",
  capabilities: { search: true, pagination: true, incrementalSync: true },
  requiresCredentials: false,
  validateCredentials: async () => ({ valid: true }),
  searchPosts: async () => ({ posts: [] }),
};
const reddit: SocialProvider = {
  ...hackernews,
  id: "reddit",
  displayName: "Reddit",
  requiresCredentials: true,
};
const providers = {
  find: (id: string) => [hackernews, reddit].find((p) => p.id === id),
  list: () => [hackernews, reddit],
};

describe.skipIf(!process.env.DATABASE_URL)("repositories (integration)", () => {
  let testDb: TestDatabase;
  let repositories: Repositories;

  beforeAll(async () => {
    testDb = await createTestDatabase();
    repositories = createRepositories(testDb.db);
  });

  afterAll(async () => {
    await testDb?.drop();
  });

  async function createTenant(label: string) {
    const [user] = await testDb.db
      .insert(users)
      .values({ name: label, email: `${label}-${crypto.randomUUID()}@example.test` })
      .returning();
    const workspace = await createWorkspaceService({ repositories }).createWorkspace(user!.id, {
      name: label,
    });
    const project = await createProjectService({ repositories }).createProject(workspace.id, {
      name: `${label} product`,
      keywords: ["crm"],
    });
    const monitor = await createMonitorService({ repositories, providers }).createMonitor(
      workspace.id,
      {
        projectId: project.id,
        name: `${label} monitor`,
        keywords: ["crm alternative"],
        platforms: ["hackernews"],
        pollingIntervalMinutes: 60,
      },
    );
    return { userId: user!.id, workspace, project, monitor };
  }

  function newLead(
    tenant: Awaited<ReturnType<typeof createTenant>>,
    externalId: string,
    overrides: Partial<NewLead> = {},
  ): NewLead {
    return {
      workspaceId: tenant.workspace.id,
      projectId: tenant.project.id,
      monitorId: tenant.monitor.id,
      monitorRunId: null,
      provider: "hackernews",
      externalId,
      sourceUrl: `https://news.ycombinator.com/item?id=${externalId}`,
      authorName: "Ada",
      authorHandle: "ada",
      authorProfileUrl: null,
      title: null,
      content: `Post ${externalId}`,
      publishedAt: new Date("2026-12-01T00:00:00Z"),
      intentScore: null,
      intentCategory: null,
      intentReason: null,
      painPointSummary: null,
      buyingSignals: [],
      relevanceSummary: null,
      metadata: {},
      ...overrides,
    };
  }

  it("creates workspaces with owner membership and unique slugs", async () => {
    const a = await createTenant("slugtest");
    const b = await createTenant("slugtest");
    expect(a.workspace.slug).toBe("slugtest");
    expect(b.workspace.slug).toBe("slugtest-2");
    await expect(
      createWorkspaceService({ repositories }).updateWorkspace(b.workspace.id, {
        slug: "slugtest",
      }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("isolates projects, monitors, runs and leads between workspaces", async () => {
    const alpha = await createTenant("alpha");
    const beta = await createTenant("beta");
    const [lead] = await repositories.leads.insertMany([newLead(alpha, "iso-1")]);
    const run = await repositories.monitorRuns.create({
      monitorId: alpha.monitor.id,
      workspaceId: alpha.workspace.id,
      provider: "hackernews",
    });

    // Reads with the wrong workspace find nothing.
    expect(await repositories.projects.findById(beta.workspace.id, alpha.project.id)).toBeNull();
    expect(await repositories.monitors.findById(beta.workspace.id, alpha.monitor.id)).toBeNull();
    expect(await repositories.leads.findById(beta.workspace.id, lead!.id)).toBeNull();
    expect(await repositories.monitorRuns.findById(beta.workspace.id, run.id)).toBeNull();

    // Writes with the wrong workspace change nothing.
    expect(
      await repositories.projects.update(beta.workspace.id, alpha.project.id, { name: "x" }),
    ).toBeNull();
    expect(
      await repositories.monitors.update(beta.workspace.id, alpha.monitor.id, { name: "x" }),
    ).toBeNull();
    expect(await repositories.leads.updateStatus(beta.workspace.id, lead!.id, "won")).toBeNull();
    expect(
      await repositories.monitorRuns.update(beta.workspace.id, run.id, { status: "failed" }),
    ).toBeNull();
    expect(await repositories.projects.delete(beta.workspace.id, alpha.project.id)).toBe(false);
    expect(await repositories.monitors.delete(beta.workspace.id, alpha.monitor.id)).toBe(false);

    // Lists only contain the workspace's own rows.
    const page = { page: 1, pageSize: 50 };
    const betaLeads = await repositories.leads.list(beta.workspace.id, {}, "newest", page);
    expect(betaLeads.items.map((l) => l.id)).not.toContain(lead!.id);
    expect((await repositories.projects.list(beta.workspace.id, page)).items).toHaveLength(1);
    expect((await repositories.monitors.list(beta.workspace.id, {}, page)).items).toHaveLength(1);
    expect((await repositories.monitorRuns.list(beta.workspace.id, {}, page)).total).toBe(0);
    expect(await repositories.leadEvents.listForLead(beta.workspace.id, lead!.id)).toEqual([]);

    // The status service treats foreign leads as missing.
    const leadService = createLeadService({
      repositories,
      unitOfWork: createUnitOfWork(testDb.db),
    });
    await expect(
      leadService.updateLeadStatus(beta.workspace.id, lead!.id, "won", beta.userId),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect((await repositories.leads.findById(alpha.workspace.id, lead!.id))?.status).toBe("new");
  });

  it("de-duplicates leads per project and provider", async () => {
    const tenant = await createTenant("dedup");
    const first = await repositories.leads.insertMany([
      newLead(tenant, "d1"),
      newLead(tenant, "d2"),
    ]);
    const second = await repositories.leads.insertMany([
      newLead(tenant, "d2"),
      newLead(tenant, "d3"),
    ]);
    expect(first).toHaveLength(2);
    expect(second.map((l) => l.externalId)).toEqual(["d3"]);
    expect(
      await repositories.leads.findExistingExternalIds(tenant.project.id, "hackernews", [
        "d1",
        "d4",
      ]),
    ).toEqual(new Set(["d1"]));
    // Same external id from another provider is a different lead.
    expect(
      await repositories.leads.insertMany([newLead(tenant, "d1", { provider: "reddit" })]),
    ).toHaveLength(1);
  });

  it("records several lead events in one write, bound to the lead's workspace", async () => {
    const tenant = await createTenant("events");
    const other = await createTenant("events-other");
    const leads = await repositories.leads.insertMany([
      newLead(tenant, "e1"),
      newLead(tenant, "e2"),
    ]);
    expect(await repositories.leadEvents.recordMany([])).toEqual([]);
    const events = await repositories.leadEvents.recordMany(
      leads.map((lead) => ({
        leadId: lead.id,
        workspaceId: tenant.workspace.id,
        actorUserId: null,
        eventType: "created" as const,
        metadata: { provider: "hackernews" },
      })),
    );
    expect(events.map((event) => event.leadId)).toEqual(leads.map((lead) => lead.id));
    expect(
      await repositories.leadEvents.listForLead(tenant.workspace.id, leads[0]!.id),
    ).toMatchObject([
      { eventType: "created", actorUserId: null, metadata: { provider: "hackernews" } },
    ]);
    // The composite foreign key refuses an event filed under another workspace, and the whole
    // batch is rejected.
    await expect(
      repositories.leadEvents.recordMany([
        {
          leadId: leads[1]!.id,
          workspaceId: tenant.workspace.id,
          actorUserId: null,
          eventType: "created",
        },
        {
          leadId: leads[1]!.id,
          workspaceId: other.workspace.id,
          actorUserId: null,
          eventType: "created",
        },
      ]),
    ).rejects.toThrow();
    expect(
      await repositories.leadEvents.listForLead(tenant.workspace.id, leads[1]!.id),
    ).toHaveLength(1);
  });
  it("filters, searches (literally) and sorts the lead inbox", async () => {
    const tenant = await createTenant("inbox");
    await repositories.leads.insertMany([
      newLead(tenant, "s1", { intentScore: 9, content: "Looking for a 100% open-source CRM" }),
      newLead(tenant, "s2", { intentScore: 5, content: "CRM pricing is wild", provider: "reddit" }),
      newLead(tenant, "s3", { intentScore: null, content: "Random_thoughts", publishedAt: null }),
    ]);
    const leadService = createLeadService({
      repositories,
      unitOfWork: createUnitOfWork(testDb.db),
    });
    const ws = tenant.workspace.id;

    const byScore = await leadService.getLeadInbox(ws, { sort: "score" });
    expect(byScore.items.map((l) => l.externalId)).toEqual(["s1", "s2", "s3"]);
    expect(
      (await leadService.getLeadInbox(ws, { minScore: "7" })).items.map((l) => l.externalId),
    ).toEqual(["s1"]);
    expect((await leadService.getLeadInbox(ws, { providers: "reddit" })).total).toBe(1);
    expect((await leadService.getLeadInbox(ws, { search: "100%" })).total).toBe(1);
    // `_` and `%` are matched literally, not as wildcards.
    expect((await leadService.getLeadInbox(ws, { search: "m_thoughts" })).total).toBe(1);
    expect((await leadService.getLeadInbox(ws, { search: "%" })).total).toBe(1);
    expect((await leadService.getLeadInbox(ws, { search: "Random_" })).total).toBe(1);
    const paged = await leadService.getLeadInbox(ws, { pageSize: "2", page: "2", sort: "score" });
    expect(paged).toMatchObject({ total: 3, totalPages: 2, page: 2 });
    expect(paged.items.map((l) => l.externalId)).toEqual(["s3"]);
  });

  it("filters leads by the run that found them and keeps them when the run is deleted", async () => {
    const tenant = await createTenant("by-run");
    const ws = tenant.workspace.id;
    const run = await repositories.monitorRuns.create({
      monitorId: tenant.monitor.id,
      workspaceId: ws,
      provider: "hackernews",
    });
    await repositories.leads.insertMany([
      newLead(tenant, "r1", { monitorRunId: run.id }),
      newLead(tenant, "r2"),
    ]);
    const leadService = createLeadService({
      repositories,
      unitOfWork: createUnitOfWork(testDb.db),
    });

    const fromRun = await leadService.getLeadInbox(ws, { runId: run.id });
    expect(fromRun.items.map((l) => [l.externalId, l.monitorRunId])).toEqual([["r1", run.id]]);
    expect((await leadService.getLeadInbox(ws, { monitorId: tenant.monitor.id })).total).toBe(2);

    // Deleting the monitor removes its runs; the leads stay, without monitor or run.
    await repositories.monitors.delete(ws, tenant.monitor.id);
    const [kept] = (await leadService.getLeadInbox(ws, { search: "Post r1" })).items;
    expect(kept).toMatchObject({ monitorId: null, monitorRunId: null });
  });

  it("changes lead status transactionally with an event", async () => {
    const tenant = await createTenant("status");
    const [lead] = await repositories.leads.insertMany([newLead(tenant, "st1")]);
    const leadService = createLeadService({
      repositories,
      unitOfWork: createUnitOfWork(testDb.db),
    });
    await leadService.updateLeadStatus(tenant.workspace.id, lead!.id, "contacted", tenant.userId);
    await leadService.updateLeadStatus(tenant.workspace.id, lead!.id, "contacted", tenant.userId);
    const history = await leadService.getLeadHistory(tenant.workspace.id, lead!.id);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      eventType: "status_changed",
      metadata: { from: "new", to: "contacted" },
    });
  });

  it("rolls back the unit of work on error", async () => {
    const tenant = await createTenant("rollback");
    const [lead] = await repositories.leads.insertMany([newLead(tenant, "rb1")]);
    await expect(
      createUnitOfWork(testDb.db).transaction(async (repos) => {
        await repos.leads.updateStatus(tenant.workspace.id, lead!.id, "won");
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect((await repositories.leads.findById(tenant.workspace.id, lead!.id))?.status).toBe("new");
  });

  it("schedules due monitors and dispatches provider runs", async () => {
    const tenant = await createTenant("sched");
    const monitorService = createMonitorService({ repositories, providers });
    await monitorService.updateMonitor(tenant.workspace.id, tenant.monitor.id, {
      platforms: ["hackernews", "reddit"],
    });
    const queue = createRecordingDiscoveryQueue();
    const scheduling = createSchedulingService({
      repositories,
      queue,
      providers,
      credentials: { resolve: async () => undefined },
    });

    const due = await repositories.monitors.findDue(new Date(), 1000);
    expect(due.map((m) => m.id)).toContain(tenant.monitor.id);
    await scheduling.scheduleDueMonitors(1000);
    const scheduled = await repositories.monitors.findById(tenant.workspace.id, tenant.monitor.id);
    expect(scheduled?.lastRunAt).not.toBeNull();
    expect(scheduled!.nextRunAt!.getTime() - scheduled!.lastRunAt!.getTime()).toBe(60 * 60_000);
    expect((await repositories.monitors.findDue(new Date(), 1000)).map((m) => m.id)).not.toContain(
      tenant.monitor.id,
    );

    const result = await scheduling.dispatchMonitorRun({
      workspaceId: tenant.workspace.id,
      monitorId: tenant.monitor.id,
      trigger: "scheduled",
    });
    expect(
      result.status === "dispatched" && result.runs.map((r) => [r.provider, r.status]),
    ).toEqual([
      ["hackernews", "queued"],
      ["reddit", "failed"],
    ]);
    const runs = await repositories.monitorRuns.list(
      tenant.workspace.id,
      { monitorId: tenant.monitor.id },
      {
        page: 1,
        pageSize: 10,
      },
    );
    expect(runs.total).toBe(2);
    expect(runs.items.find((r) => r.provider === "reddit")).toMatchObject({
      status: "failed",
      errorMessage: expect.stringMatching(/not configured/),
    });

    // Runs that never finish are failed by maintenance; finished runs are untouched.
    expect(
      await repositories.monitorRuns.failStale(new Date(Date.now() - 60_000), "stale", new Date()),
    ).toBe(0);
    // System-wide: also fails queued runs left by earlier tests in this database.
    expect(
      await repositories.monitorRuns.failStale(new Date(Date.now() + 60_000), "stale", new Date()),
    ).toBeGreaterThanOrEqual(1);
    const afterCleanup = await repositories.monitorRuns.list(
      tenant.workspace.id,
      { monitorId: tenant.monitor.id },
      {
        page: 1,
        pageSize: 10,
      },
    );
    expect(
      afterCleanup.items.map((r) => [r.provider, r.status, r.errorMessage?.slice(0, 5)]).sort(),
    ).toEqual([
      ["hackernews", "failed", "stale"],
      ["reddit", "failed", "Reddi"],
    ]);

    // Pausing removes the monitor from the schedule.
    await monitorService.pauseMonitor(tenant.workspace.id, tenant.monitor.id);
    expect(await repositories.monitors.countActive(tenant.workspace.id)).toBe(0);
  });

  it("stores only ciphertext for provider credentials and resets validation on update", async () => {
    const tenant = await createTenant("creds");
    const service = createProviderCredentialService({ repositories, providers, cipher });
    await service.connect(tenant.workspace.id, "reddit", {
      apiKey: "plain-key",
      configuration: {},
    });
    await service.validate(tenant.workspace.id, "reddit");
    let stored = await repositories.providerCredentials.find(tenant.workspace.id, "reddit");
    expect(stored?.status).toBe("valid");
    expect(stored?.encryptedApiKey).not.toContain("plain-key");

    await service.connect(tenant.workspace.id, "reddit", {
      apiKey: "new-key",
      configuration: { a: "b" },
    });
    stored = await repositories.providerCredentials.find(tenant.workspace.id, "reddit");
    expect(stored).toMatchObject({
      status: "unvalidated",
      lastValidatedAt: null,
      configuration: { a: "b" },
    });
    expect(
      (await repositories.providerCredentials.listForWorkspace(tenant.workspace.id)).length,
    ).toBe(1);

    const other = await createTenant("creds-other");
    expect(await repositories.providerCredentials.find(other.workspace.id, "reddit")).toBeNull();
    expect(await repositories.providerCredentials.delete(other.workspace.id, "reddit")).toBe(false);
    await service.disconnect(tenant.workspace.id, "reddit");
    expect(await repositories.providerCredentials.find(tenant.workspace.id, "reddit")).toBeNull();
  });

  it("keeps one AI key per workspace, replaces it in place and deletes it with the workspace", async () => {
    const tenant = await createTenant("ai-key");
    const other = await createTenant("ai-key-other");
    const verifiedAt = new Date("2026-12-07T10:00:00.000Z");

    const first = await repositories.workspaceAISettings.upsert({
      workspaceId: tenant.workspace.id,
      provider: "gemini",
      model: null,
      encryptedApiKey: "ciphertext-1",
      verifiedAt,
    });
    const replaced = await repositories.workspaceAISettings.upsert({
      workspaceId: tenant.workspace.id,
      provider: "openai",
      model: "gpt-test",
      encryptedApiKey: "ciphertext-2",
      verifiedAt,
    });
    expect(replaced).toMatchObject({
      id: first.id,
      provider: "openai",
      model: "gpt-test",
      encryptedApiKey: "ciphertext-2",
      verifiedAt,
    });
    expect(await repositories.workspaceAISettings.find(other.workspace.id)).toBeNull();
    expect(await repositories.workspaceAISettings.delete(other.workspace.id)).toBe(false);

    await testDb.db.delete(workspaces).where(eq(workspaces.id, tenant.workspace.id));
    expect(await repositories.workspaceAISettings.find(tenant.workspace.id)).toBeNull();
  });

  it("computes dashboard statistics for one workspace only", async () => {
    const tenant = await createTenant("stats");
    const noise = await createTenant("stats-noise");
    await repositories.leads.insertMany([
      newLead(tenant, "x1", { intentScore: 9 }),
      newLead(tenant, "x2", { intentScore: 7, provider: "reddit" }),
      newLead(tenant, "x3", { intentScore: 3 }),
      newLead(tenant, "x4"),
      newLead(noise, "n1", { intentScore: 10 }),
    ]);
    await repositories.monitorRuns.create({
      monitorId: tenant.monitor.id,
      workspaceId: tenant.workspace.id,
      provider: "hackernews",
    });

    const stats = await createStatisticsService({ repositories }).getDiscoveryStatistics(
      tenant.workspace.id,
    );
    expect(stats).toMatchObject({
      totalLeads: 4,
      highIntentLeads: 2,
      leadsToday: 4,
      unscoredLeads: 1,
      activeMonitors: 1,
    });
    expect(stats.leadsByProvider).toEqual([
      { provider: "hackernews", count: 3 },
      { provider: "reddit", count: 1 },
    ]);
    expect(stats.leadsByStatus).toEqual([{ status: "new", count: 4 }]);
    expect(stats.scoreDistribution.filter((s) => s.count > 0)).toEqual([
      { score: 3, count: 1 },
      { score: 7, count: 1 },
      { score: 9, count: 1 },
    ]);
    expect(stats.recentRuns).toHaveLength(1);
    expect(stats.recentRuns[0]?.monitorName).toBe("stats monitor");
    // All four were discovered today (UTC); the 13 earlier days are zero-filled.
    expect(stats.leadsByDay).toHaveLength(14);
    expect(stats.leadsByDay.at(-1)).toEqual({
      day: new Date().toISOString().slice(0, 10),
      count: 4,
      highIntent: 2,
    });
    expect(stats.leadsByDay.slice(0, -1).every((day) => day.count === 0)).toBe(true);
  });
});
