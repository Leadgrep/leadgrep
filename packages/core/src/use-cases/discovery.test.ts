import type { IntentAssessment, NormalizedPost, SocialProvider } from "@leadgrep/types";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { InvalidStateError } from "../errors";
import type { DomainEvent } from "../events/domain-events";
import type { Repositories } from "../interfaces/repositories";
import type { IntentScorer } from "../interfaces/services";
import {
  createStaticAIResolver,
  createInMemoryRepositories,
  createInMemoryStore,
  createInMemoryUnitOfWork,
  type InMemoryStore,
} from "../testing";
import {
  ABANDONED_RUN_MESSAGE,
  createDiscoveryService,
  type DiscoveryServiceDependencies,
} from "./discovery";
import { createMonitorService } from "./monitors";
import { createProjectService } from "./projects";
import { createWorkspaceService } from "./workspaces";

const NOW = new Date("2026-12-04T10:00:00.000Z");
const OWNER = "11111111-1111-4111-8111-111111111111";

function post(id: string, content: string, hoursAgo = 1): NormalizedPost {
  return {
    provider: "hackernews",
    externalId: id,
    sourceUrl: `https://news.ycombinator.com/item?id=${id}`,
    content,
    authorHandle: "ada",
    publishedAt: new Date(NOW.getTime() - hoursAgo * 3_600_000),
  };
}

function assessment(
  externalId: string,
  intentScore: number,
  overrides: Partial<IntentAssessment> = {},
) {
  return {
    externalId,
    intentScore,
    intentCategory: "seeking_recommendation" as const,
    intentReason: "Asks for a tool",
    painPointSummary: "Needs a CRM",
    buyingSignals: ["asks for recommendations"],
    relevanceSummary: "Matches the product",
    ...overrides,
  };
}

let store: InMemoryStore;
let repositories: Repositories;
let events: DomainEvent[];
let searchPosts: ReturnType<typeof vi.fn<SocialProvider["searchPosts"]>>;
let provider: SocialProvider;
let workspaceId: string;

beforeEach(async () => {
  store = createInMemoryStore();
  repositories = createInMemoryRepositories(store, () => NOW);
  events = [];
  searchPosts = vi.fn<SocialProvider["searchPosts"]>(async () => ({ posts: [] }));
  provider = {
    id: "hackernews",
    displayName: "Hacker News",
    capabilities: { search: true, pagination: false, incrementalSync: true },
    requiresCredentials: false,
    validateCredentials: async () => ({ valid: true }),
    searchPosts,
  };
  workspaceId = (
    await createWorkspaceService({ repositories }).createWorkspace(OWNER, { name: "W" })
  ).id;
});

async function setup(
  monitorInput: {
    keywords?: string[];
    matchKeywords?: string[];
    booleanQuery?: string;
    excludedKeywords?: string[];
  } = {},
  overrides: Partial<DiscoveryServiceDependencies> = {},
) {
  const project = await createProjectService({ repositories }).createProject(workspaceId, {
    name: "Pipeline CRM",
    keywords: ["crm"],
    excludedKeywords: ["spam"],
  });
  const monitor = await createMonitorService({ repositories }).createMonitor(workspaceId, {
    projectId: project.id,
    name: "CRM",
    keywords: monitorInput.keywords ?? ["crm alternative"],
    matchKeywords: monitorInput.matchKeywords,
    booleanQuery: monitorInput.booleanQuery,
    excludedKeywords: monitorInput.excludedKeywords ?? ["hiring"],
    platforms: ["hackernews"],
  });
  const run = await repositories.monitorRuns.create({
    monitorId: monitor.id,
    workspaceId,
    provider: "hackernews",
  });
  const service = createDiscoveryService({
    repositories,
    unitOfWork: createInMemoryUnitOfWork(repositories),
    providers: {
      find: (id) => (id === provider.id ? provider : undefined),
      list: () => [provider],
    },
    credentials: { resolve: async () => undefined },
    clock: { now: () => NOW },
    events: { publish: async (event) => void events.push(event) },
    ...overrides,
  });
  const job = {
    workspaceId,
    monitorId: monitor.id,
    runId: run.id,
    provider: "hackernews",
    trigger: "manual" as const,
  };
  return { project, monitor, run, service, job };
}

describe("discovery pipeline", () => {
  it("filters, scores and stores leads, then completes the run", async () => {
    searchPosts.mockResolvedValueOnce({
      posts: [
        post("1", "Any good CRM alternative to Salesforce? Happy to pay.", 2),
        post("2", "We're hiring a CRM engineer"),
        post("3", "Spam spam CRM alternative"),
        post("4", "CRM alternative thoughts, just musing", 5),
        post("5", "Totally unrelated crm alternative chatter", 3),
      ],
    });
    const scorer: IntentScorer = {
      scorePosts: vi.fn(async (_ctx, posts) => ({
        assessments: posts.flatMap((p: NormalizedPost) =>
          p.externalId === "1"
            ? [assessment("1", 9)]
            : p.externalId === "4"
              ? [assessment("4", 4, { intentCategory: "general_discussion" })]
              : p.externalId === "5"
                ? [assessment("5", 2, { intentCategory: "irrelevant" })]
                : [],
        ),
        usage: { inputTokens: 100, outputTokens: 20, totalTokens: 120 },
      })),
    };
    const { service, job, monitor, project } = await setup(
      {},
      { ai: createStaticAIResolver({ scorer }) },
    );

    expect(await service.runProviderSearch(job)).toEqual({
      status: "succeeded",
      postsFetched: 5,
      postsFiltered: 3,
      leadsCreated: 2,
    });

    // Provider got monitor keywords, combined exclusions and the first-run lookback.
    expect(searchPosts).toHaveBeenCalledWith(
      expect.objectContaining({
        keywords: ["crm alternative"],
        excludedKeywords: ["hiring", "spam"],
        since: new Date(NOW.getTime() - 72 * 3_600_000),
        limit: 100,
      }),
    );
    // The scorer saw the project context and only posts that passed the filters.
    expect(vi.mocked(scorer.scorePosts).mock.calls[0]?.[0]).toMatchObject({ name: "Pipeline CRM" });
    expect(
      vi.mocked(scorer.scorePosts).mock.calls[0]?.[1].map((p: NormalizedPost) => p.externalId),
    ).toEqual(["1", "4", "5"]);

    const leads = [...store.leads.values()].sort((a, b) =>
      a.externalId.localeCompare(b.externalId),
    );
    expect(leads.map((l) => [l.externalId, l.intentScore, l.intentCategory])).toEqual([
      ["1", 9, "seeking_recommendation"],
      ["4", 4, "general_discussion"],
    ]);
    expect(leads[0]).toMatchObject({
      projectId: project.id,
      monitorId: monitor.id,
      monitorRunId: job.runId,
      authorHandle: "ada",
    });

    const run = store.monitorRuns.get(job.runId)!;
    expect(run).toMatchObject({
      status: "succeeded",
      postsFetched: 5,
      postsFiltered: 3,
      leadsCreated: 2,
    });
    expect(run.metadata).toMatchObject({
      scored: true,
      ai: { provider: "gemini", model: "test-model", keySource: "server" },
      aiUsage: { totalTokens: 120 },
      rejected: { excludedKeyword: 2, lowIntent: 1 },
    });
    // Cursor advances to the newest fetched post (rejected posts count as seen).
    expect((await repositories.discoveryCursors.get(monitor.id, "hackernews"))?.lastSeenAt).toEqual(
      new Date(NOW.getTime() - 3_600_000),
    );
    expect(events.map((e) => e.type)).toEqual(["leads.discovered", "monitor_run.finished"]);
    expect(events[0]).toMatchObject({ topScore: 9 });

    // Each new lead's history starts with one "created" event, written with the leads.
    const created = store.leadEvents.filter((event) => event.eventType === "created");
    expect(created.map((event) => event.leadId).sort()).toEqual(
      leads.map((lead) => lead.id).sort(),
    );
    expect(created.find((event) => event.leadId === leads[0]!.id)).toMatchObject({
      workspaceId,
      actorUserId: null,
      metadata: { monitorId: monitor.id, runId: job.runId, provider: "hackernews", intentScore: 9 },
    });
  });

  it("stores matching posts unscored when no AI scorer is configured", async () => {
    searchPosts.mockResolvedValueOnce({ posts: [post("1", "crm alternative?")] });
    const { service, job } = await setup();
    await service.runProviderSearch(job);
    expect([...store.leads.values()].map((l) => [l.externalId, l.intentScore])).toEqual([
      ["1", null],
    ]);
    expect(store.monitorRuns.get(job.runId)?.metadata).toMatchObject({ scored: false });
  });

  it("fails the run with the resolver's message when the workspace's AI key is unusable", async () => {
    searchPosts.mockResolvedValueOnce({ posts: [post("1", "crm alternative?")] });
    const { service, job } = await setup(
      {},
      {
        ai: {
          resolve: async () => {
            throw new InvalidStateError("Enter the AI key again");
          },
        },
      },
    );
    expect(await service.runProviderSearch(job)).toEqual({
      status: "failed",
      message: "Enter the AI key again",
    });
    expect(store.leads.size).toBe(0);
    expect(store.leadEvents).toHaveLength(0);
  });

  it("applies the boolean query and searches its positive terms", async () => {
    searchPosts.mockResolvedValueOnce({
      posts: [post("1", "Recommend a CRM please"), post("2", "CRM for jobs board")],
    });
    const { service, job } = await setup({
      keywords: [],
      booleanQuery: "crm (recommend OR alternative) -jobs",
    });
    await service.runProviderSearch(job);
    expect(searchPosts.mock.calls[0]?.[0].keywords).toEqual(["crm", "recommend", "alternative"]);
    expect([...store.leads.values()].map((l) => l.externalId)).toEqual(["1"]);
  });

  it("skips posts already stored and uses the cursor with overlap on the next run", async () => {
    searchPosts.mockResolvedValue({ posts: [post("1", "crm alternative?", 1)] });
    const first = await setup();
    await first.service.runProviderSearch(first.job);

    const secondRun = await repositories.monitorRuns.create({
      monitorId: first.monitor.id,
      workspaceId,
      provider: "hackernews",
    });
    const outcome = await first.service.runProviderSearch({ ...first.job, runId: secondRun.id });
    expect(outcome).toMatchObject({ status: "succeeded", leadsCreated: 0 });
    expect(store.leads.size).toBe(1);
    expect(store.monitorRuns.get(secondRun.id)?.metadata).toMatchObject({ alreadyKnown: 1 });
    // Known posts get no second "created" event.
    expect(store.leadEvents.filter((event) => event.eventType === "created")).toHaveLength(1);
    expect(searchPosts.mock.calls[1]?.[0].since).toEqual(
      new Date(NOW.getTime() - 3_600_000 - 15 * 60_000),
    );
  });

  it("searches the keywords but keeps posts mentioning a match keyword", async () => {
    searchPosts.mockResolvedValueOnce({
      posts: [
        post("1", "Which CRM do you use for a 5-person team?"),
        post("2", "Can anyone recommend a crm"),
        post("3", "Looking for a project management tool"),
      ],
    });
    const { service, job } = await setup({
      keywords: ["recommend a crm"],
      matchKeywords: ["crm"],
    });
    await service.runProviderSearch(job);
    expect(searchPosts.mock.calls[0]?.[0].keywords).toEqual(["recommend a crm"]);
    expect([...store.leads.values()].map((l) => l.externalId).sort()).toEqual(["1", "2"]);
  });

  it("backfills a window once without moving the incremental cursor back", async () => {
    searchPosts.mockResolvedValueOnce({
      posts: [post("1", "crm alternative?", 1)],
      nextCursor: "seen-1",
    });
    const first = await setup();
    await first.service.runProviderSearch(first.job);
    const cursorAfterFirstRun = store.cursors.get(`${first.monitor.id}:hackernews`);

    const backfill = async () => {
      const run = await repositories.monitorRuns.create({
        monitorId: first.monitor.id,
        workspaceId,
        provider: "hackernews",
      });
      const outcome = await first.service.runProviderSearch({
        ...first.job,
        runId: run.id,
        backfillDays: 30,
      });
      return { run, outcome };
    };

    searchPosts.mockResolvedValueOnce({ posts: [post("2", "any crm alternative", 24 * 20)] });
    const { run, outcome } = await backfill();
    expect(outcome).toMatchObject({ status: "succeeded", leadsCreated: 1 });
    const request = searchPosts.mock.calls[1]![0];
    expect(request.since).toEqual(new Date(NOW.getTime() - 30 * 24 * 3_600_000));
    expect(request.mode).toBe("backfill");
    // The provider's state (e.g. pages already seen) is shared with backfills.
    expect(request.cursor).toBe("seen-1");
    expect(store.monitorRuns.get(run.id)?.metadata).toMatchObject({ backfillDays: 30 });
    expect(
      store.leadEvents.find((event) => event.metadata.runId === run.id)?.metadata,
    ).toMatchObject({ backfillDays: 30 });
    // The watermark stays at the newest post seen; without new state the cursor is kept.
    expect(store.cursors.get(`${first.monitor.id}:hackernews`)).toMatchObject({
      lastSeenAt: cursorAfterFirstRun?.lastSeenAt,
      cursor: "seen-1",
    });

    searchPosts.mockResolvedValueOnce({ posts: [], nextCursor: "seen-2" });
    await backfill();
    expect(store.cursors.get(`${first.monitor.id}:hackernews`)?.cursor).toBe("seen-2");
  });

  it("re-throws transient errors before the final attempt without storing anything", async () => {
    searchPosts.mockRejectedValueOnce(Object.assign(new Error("timeout"), { retryable: true }));
    const { service, job } = await setup();
    await expect(service.runProviderSearch(job, { finalAttempt: false })).rejects.toThrow(
      "timeout",
    );
    expect(store.monitorRuns.get(job.runId)?.status).toBe("running");
    expect(store.leads.size).toBe(0);
  });

  it("fails the run on permanent errors with a safe message", async () => {
    const providerError = Object.assign(new Error("Hacker News rejected the credentials"), {
      name: "ProviderError",
      retryable: false,
    });
    searchPosts.mockRejectedValueOnce(providerError);
    const { service, job } = await setup();
    expect(await service.runProviderSearch(job, { finalAttempt: false })).toEqual({
      status: "failed",
      message: "Hacker News rejected the credentials",
    });
    expect(store.monitorRuns.get(job.runId)).toMatchObject({ status: "failed" });
    expect(events.at(-1)).toMatchObject({ type: "monitor_run.finished", status: "failed" });
  });

  it("hides unexpected error details on the final attempt", async () => {
    searchPosts.mockRejectedValueOnce(new Error("connect ECONNREFUSED 10.1.2.3 token=abc"));
    const { service, job } = await setup();
    const outcome = await service.runProviderSearch(job, { finalAttempt: true });
    expect(outcome.status).toBe("failed");
    expect(store.monitorRuns.get(job.runId)?.errorMessage).toBe(
      "Unexpected error while searching Hacker News. See the worker logs for details.",
    );
  });

  it("fails providers that need credentials but have none", async () => {
    provider = { ...provider, requiresCredentials: true };
    const { service, job } = await setup();
    expect(await service.runProviderSearch(job, { finalAttempt: false })).toEqual({
      status: "failed",
      message: "Hacker News is not configured. Add credentials in provider settings.",
    });
    expect(searchPosts).not.toHaveBeenCalled();
  });

  it("does not re-process finished or missing runs", async () => {
    const { service, job } = await setup();
    await service.runProviderSearch(job);
    expect(await service.runProviderSearch(job)).toEqual({
      status: "skipped",
      reason: "run_already_finished",
    });
    expect(await service.runProviderSearch({ ...job, runId: crypto.randomUUID() })).toEqual({
      status: "skipped",
      reason: "run_not_found",
    });
    expect(searchPosts).toHaveBeenCalledTimes(1);
  });

  it("abandons interrupted runs, but never finished ones", async () => {
    const { service, job, run } = await setup();
    await repositories.monitorRuns.update(workspaceId, run.id, { status: "running" });

    expect(await service.abandonRun(job)).toBe(true);
    expect(await repositories.monitorRuns.findById(workspaceId, run.id)).toMatchObject({
      status: "failed",
      errorMessage: ABANDONED_RUN_MESSAGE,
      completedAt: NOW,
    });
    expect(events).toContainEqual(
      expect.objectContaining({ type: "monitor_run.finished", status: "failed", runId: run.id }),
    );

    expect(await service.abandonRun(job)).toBe(false);
    expect(await service.abandonRun({ ...job, runId: crypto.randomUUID() })).toBe(false);
  });

  it("ignores assessments for posts outside the batch", async () => {
    searchPosts.mockResolvedValueOnce({ posts: [post("1", "crm alternative?")] });
    const scorer: IntentScorer = {
      scorePosts: async () => ({ assessments: [assessment("1", 8), assessment("999", 10)] }),
    };
    const { service, job } = await setup({}, { ai: createStaticAIResolver({ scorer }) });
    await service.runProviderSearch(job);
    expect([...store.leads.values()].map((l) => l.externalId)).toEqual(["1"]);
  });
});

describe("monitor boolean query validation", () => {
  it("rejects invalid boolean queries on create", async () => {
    const project = await createProjectService({ repositories }).createProject(workspaceId, {
      name: "P",
    });
    await expect(
      createMonitorService({ repositories }).createMonitor(workspaceId, {
        projectId: project.id,
        name: "M",
        booleanQuery: '"crm AND (alternative',
        platforms: ["hackernews"],
      }),
    ).rejects.toThrow(/Invalid boolean query/);
  });
});
