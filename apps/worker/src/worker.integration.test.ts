import {
  createMonitorService,
  createProjectService,
  createWorkspaceService,
  noopLogger,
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
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startWorker, type RunningWorker } from "./worker";

/** Test-only provider: never searches anything (the provider-search processor arrives later). */
const testProvider: LeadGrepProvider = {
  id: "hackernews",
  displayName: "Test provider",
  capabilities: { search: true, pagination: false, incrementalSync: false },
  requiresCredentials: false,
  validateCredentials: async () => ({ valid: true }),
  searchPosts: async () => ({ posts: [] }),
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

const canRun = Boolean(
  process.env.DATABASE_URL && process.env.REDIS_URL && process.env.ENCRYPTION_KEY,
);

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
      },
      logger: noopLogger,
      providers: new ProviderRegistry().register(testProvider),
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

  it("schedules a due monitor and dispatches provider runs end to end", async () => {
    const repositories = createRepositories(testDb.db);
    const [user] = await testDb.db
      .insert(users)
      .values({ name: "Worker test", email: `worker-${crypto.randomUUID()}@example.test` })
      .returning();
    const workspace = await createWorkspaceService({ repositories }).createWorkspace(user!.id, {
      name: "Worker test",
    });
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
      (page) => page.total >= 2,
    );
    expect(runs.items.map((run) => [run.provider, run.status]).sort()).toEqual([
      ["hackernews", "queued"],
      ["reddit", "failed"],
    ]);
    const hnRun = runs.items.find((run) => run.provider === "hackernews")!;
    expect(await queues.providerSearch.getJob(`provider-search-${hnRun.id}`)).toBeDefined();

    const scheduled = await repositories.monitors.findById(workspace.id, monitor.id);
    expect(scheduled?.lastRunAt).not.toBeNull();
    expect(scheduled!.nextRunAt!.getTime()).toBeGreaterThan(Date.now());
  });

  it("stops gracefully and idempotently", async () => {
    await Promise.all([worker.stop(), worker.stop()]);
    await expect(fetch(`http://127.0.0.1:${worker.healthPort}/health`)).rejects.toThrow();
  });
});
