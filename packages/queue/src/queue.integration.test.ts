import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createRedisConnection, pingRedis, type RedisConnection } from "./connection";
import { JOB_NAMES, SCHEDULER_IDS } from "./definitions";
import { createDiscoveryQueue } from "./discovery-queue";
import { createQueues, type LeadGrepQueues } from "./queues";
import { registerJobSchedulers } from "./schedulers";

const WS = crypto.randomUUID();

describe.skipIf(!process.env.REDIS_URL)("queues (integration)", () => {
  // A unique prefix isolates this run from the dev worker and other test runs.
  const prefix = `leadgrep-test-${crypto.randomUUID().slice(0, 8)}`;
  let connection: RedisConnection;
  let queues: LeadGrepQueues;

  beforeAll(async () => {
    connection = createRedisConnection(process.env.REDIS_URL!, { connectionName: "leadgrep-test" });
    queues = createQueues(connection, { prefix });
  });

  afterAll(async () => {
    if (!queues) return;
    for (const queue of Object.values(queues)) {
      if (typeof queue === "object") await queue.obliterate({ force: true });
    }
    await queues.close();
    connection.disconnect();
  });

  it("pings Redis", async () => {
    expect(await pingRedis(connection)).toBe(true);
  });

  it("de-duplicates pending runs per monitor", async () => {
    const discovery = createDiscoveryQueue(queues);
    const monitorA = crypto.randomUUID();
    const monitorB = crypto.randomUUID();

    const first = await discovery.enqueueMonitorRun({
      workspaceId: WS,
      monitorId: monitorA,
      trigger: "scheduled",
    });
    const again = await discovery.enqueueMonitorRun({
      workspaceId: WS,
      monitorId: monitorA,
      trigger: "manual",
    });
    const other = await discovery.enqueueMonitorRun({
      workspaceId: WS,
      monitorId: monitorB,
      trigger: "manual",
    });

    expect(first.deduplicated).toBe(false);
    expect(again).toEqual({ jobId: first.jobId, deduplicated: true });
    expect(other.deduplicated).toBe(false);
    expect(await queues.monitorScheduling.getJobCountByTypes("waiting", "prioritized")).toBe(2);

    // Once the pending job is gone, the monitor can be queued again.
    const job = await queues.monitorScheduling.getJob(first.jobId);
    await job!.remove();
    const later = await discovery.enqueueMonitorRun({
      workspaceId: WS,
      monitorId: monitorA,
      trigger: "scheduled",
    });
    expect(later.deduplicated).toBe(false);
  });

  it("validates payloads before enqueueing", async () => {
    const discovery = createDiscoveryQueue(queues);
    await expect(
      discovery.enqueueMonitorRun({ workspaceId: "nope", monitorId: WS, trigger: "manual" }),
    ).rejects.toThrow(/Invalid payload/);
  });

  it("enqueues one provider search per run idempotently", async () => {
    const discovery = createDiscoveryQueue(queues);
    const job = {
      workspaceId: WS,
      monitorId: WS,
      runId: crypto.randomUUID(),
      provider: "hackernews",
      trigger: "manual",
    } as const;
    const a = await discovery.enqueueProviderSearch(job);
    const b = await discovery.enqueueProviderSearch(job);
    expect(a.jobId).toBe(b.jobId);
    expect(await queues.providerSearch.getJobCounts("waiting")).toEqual({ waiting: 1 });
    const stored = await queues.providerSearch.getJob(a.jobId);
    expect(stored?.opts.attempts).toBe(3);
  });

  it("registers job schedulers idempotently", async () => {
    await registerJobSchedulers(queues);
    await registerJobSchedulers(queues, { monitorTickEveryMs: 30_000 });
    const tick = await queues.monitorScheduling.getJobScheduler(SCHEDULER_IDS.monitorTick);
    expect(tick).toMatchObject({ name: JOB_NAMES.scheduleDueMonitors, every: 30_000 });
    expect(await queues.monitorScheduling.getJobSchedulersCount()).toBe(1);
    const cleanup = await queues.maintenance.getJobScheduler(SCHEDULER_IDS.staleRunCleanup);
    expect(cleanup).toMatchObject({ name: JOB_NAMES.failStaleRuns, pattern: "17 * * * *" });
  });
});
