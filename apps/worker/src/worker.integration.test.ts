import {
  createMonitorService,
  createProjectService,
  createWorkspaceAIService,
  createWorkspaceService,
  noopLogger,
  type AIServiceFactory,
  type AISettings,
  type IntentScorer,
} from "@leadgrep/core";
import { createRepositories, users } from "@leadgrep/database";
import { createTestDatabase, type TestDatabase } from "@leadgrep/database/testing";
import { ProviderRegistry, type LeadGrepProvider } from "@leadgrep/providers";
import {
  createQueues,
  createRedisConnection,
  type LeadGrepQueues,
  type RedisConnection,
} from "@leadgrep/queue";
import { createCredentialCipher } from "@leadgrep/security";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startWorker, type RunningWorker } from "./worker";

/** Test-only provider (registered under the hackernews id) returning two fixed posts. */
const testProvider: LeadGrepProvider = {
  id: "hackernews",
  displayName: "Test provider",
  capabilities: { search: true, pagination: false, incrementalSync: false },
  requiresCredentials: false,
  validateCredentials: async () => ({ valid: true }),
  searchPosts: async () => ({
    posts: [
      {
        provider: "hackernews",
        externalId: "buyer",
        sourceUrl: "https://example.test/buyer",
        content: "Looking for a CRM alternative, ready to pay",
        publishedAt: new Date(Date.now() - 60_000),
      },
      {
        provider: "hackernews",
        externalId: "noise",
        sourceUrl: "https://example.test/noise",
        content: "CRM alternative memes",
        publishedAt: new Date(Date.now() - 120_000),
      },
    ],
  }),
  metadata: {
    description: "test",
    availability: "experimental",
    credentialFields: [],
    configFields: [],
    setupInstructions: [],
  },
};

async function waitFor<T>(read: () => Promise<T>, done: (value: T) => boolean, timeoutMs = 15_000) {
  const started = Date.now();
  for (;;) {
    const value = await read();
    if (done(value)) return value;
    if (Date.now() - started > timeoutMs)
      throw new Error(`Timed out; last value: ${JSON.stringify(value)}`);
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

/** Test-only scorer: high intent for "buyer", irrelevant for everything else. */
const testScorer: IntentScorer = {
  scorePosts: async (_context, posts) => ({
    assessments: posts.map((post) => ({
      externalId: post.externalId,
      intentScore: post.externalId === "buyer" ? 9 : 1,
      intentCategory: post.externalId === "buyer" ? "active_buying" : "irrelevant",
      intentReason: "test",
      painPointSummary: "",
      buyingSignals: [],
      relevanceSummary: "test",
    })),
  }),
};

const canRun = Boolean(
  process.env.DATABASE_URL && process.env.REDIS_URL && process.env.ENCRYPTION_KEY,
);

/** Records which keys the worker builds AI clients for; every client uses `testScorer`. */
const aiKeysUsed: AISettings[] = [];
const testAIFactory: AIServiceFactory = {
  create(settings) {
    aiKeysUsed.push(settings);
    return {
      provider: settings.provider,
      model: settings.model ?? "test-default",
      scorer: testScorer,
      replies: { generateReply: async () => ({ reply: "unused", model: "test" }) },
    };
  },
  verify: async () => undefined,
  defaultModel: () => "test-default",
};

describe.skipIf(!canRun)("worker (integration)", () => {
  const prefix = `leadgrep-test-${crypto.randomUUID().slice(0, 8)}`;
  let testDb: TestDatabase;
  let worker: RunningWorker;
  let redis: RedisConnection;
  let queues: LeadGrepQueues;

  beforeAll(async () => {
    testDb = await createTestDatabase();
    worker = await startWorker({
      env: {
        DATABASE_URL: testDb.url,
        REDIS_URL: process.env.REDIS_URL!,
        ENCRYPTION_KEY: process.env.ENCRYPTION_KEY!,
        WORKER_CONCURRENCY: 2,
        WORKER_HEALTH_PORT: 0,
        NODE_ENV: "test",
        ENABLE_MOCK_PROVIDER: false,
        AI_PROVIDER: "gemini",
      },
      logger: noopLogger,
      providers: new ProviderRegistry().register(testProvider),
      // No server AI key in `env`: leads only get scores through the workspace's own key.
      aiFactory: testAIFactory,
      queuePrefix: prefix,
      monitorTickEveryMs: 500,
    });
    redis = createRedisConnection(process.env.REDIS_URL!);
    queues = createQueues(redis, { prefix });
  });

  afterAll(async () => {
    await worker?.stop();
    if (queues) {
      for (const queue of Object.values(queues)) {
        if (typeof queue === "object") await queue.obliterate({ force: true });
      }
      await queues.close();
    }
    redis?.disconnect();
    await testDb?.drop();
  });

  it("serves a health endpoint", async () => {
    const response = await fetch(`http://127.0.0.1:${worker.healthPort}/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: "ok",
      checks: { database: "ok", redis: "ok" },
    });
    expect((await fetch(`http://127.0.0.1:${worker.healthPort}/other`)).status).toBe(404);
  });

  it("schedules, dispatches, searches, scores and stores leads end to end", async () => {
    const repositories = createRepositories(testDb.db);
    const [user] = await testDb.db
      .insert(users)
      .values({ name: "Worker test", email: `worker-${crypto.randomUUID()}@example.test` })
      .returning();
    const workspace = await createWorkspaceService({ repositories }).createWorkspace(user!.id, {
      name: "Worker test",
    });
    // The workspace's own AI key, stored encrypted exactly as the web app does.
    await createWorkspaceAIService({
      repositories,
      cipher: createCredentialCipher(process.env.ENCRYPTION_KEY!),
      factory: testAIFactory,
    }).saveKey(workspace.id, { provider: "openai", apiKey: "sk-workspace-test-key" });
    const project = await createProjectService({ repositories }).createProject(workspace.id, {
      name: "Product",
      keywords: ["crm"],
    });
    const monitor = await createMonitorService({ repositories }).createMonitor(workspace.id, {
      projectId: project.id,
      name: "Due now",
      keywords: ["crm alternative"],
      platforms: ["hackernews", "reddit"],
    });

    const runs = await waitFor(
      () =>
        repositories.monitorRuns.list(
          workspace.id,
          { monitorId: monitor.id },
          { page: 1, pageSize: 10 },
        ),
      (page) =>
        page.total >= 2 &&
        page.items.every((run) => run.status !== "queued" && run.status !== "running"),
    );
    expect(runs.items.map((run) => [run.provider, run.status]).sort()).toEqual([
      ["hackernews", "succeeded"],
      ["reddit", "failed"],
    ]);
    expect(runs.items.find((run) => run.provider === "hackernews")).toMatchObject({
      postsFetched: 2,
      postsFiltered: 1,
      leadsCreated: 1,
      metadata: { ai: { provider: "openai", model: "test-default", keySource: "workspace" } },
    });
    // The worker decrypted the workspace's key from PostgreSQL.
    expect(aiKeysUsed).toContainEqual({
      provider: "openai",
      apiKey: "sk-workspace-test-key",
      model: null,
    });

    const leads = await repositories.leads.list(workspace.id, {}, "score", {
      page: 1,
      pageSize: 10,
    });
    expect(leads.items.map((lead) => [lead.externalId, lead.intentScore, lead.monitorId])).toEqual([
      ["buyer", 9, monitor.id],
    ]);
    expect(await repositories.discoveryCursors.get(monitor.id, "hackernews")).not.toBeNull();

    const scheduled = await repositories.monitors.findById(workspace.id, monitor.id);
    expect(scheduled?.lastRunAt).not.toBeNull();
    expect(scheduled!.nextRunAt!.getTime()).toBeGreaterThan(Date.now());
  });

  it("stops gracefully and idempotently", async () => {
    await Promise.all([worker.stop(), worker.stop()]);
    await expect(fetch(`http://127.0.0.1:${worker.healthPort}/health`)).rejects.toThrow();
  });
});
