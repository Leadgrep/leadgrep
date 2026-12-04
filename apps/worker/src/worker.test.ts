import { noopLogger } from "@leadgrep/core";
import { JOB_NAMES, UnrecoverableError, type Job } from "@leadgrep/queue";
import { describe, expect, it, vi } from "vitest";
import { evaluateHealth } from "./health";
import { createMaintenanceProcessor, createMonitorSchedulingProcessor } from "./processors";

const job = (name: string, data: unknown) => ({ name, data }) as Job;
const WS = "8f0b6c1e-2a4d-4c7a-9b1e-3d5f7a9c0e21";

function schedulingFake() {
  return {
    scheduleDueMonitors: vi.fn(async () => ({ scheduled: 2, failed: 0 })),
    dispatchMonitorRun: vi.fn(async () => ({ status: "dispatched" as const, runs: [] })),
    failStaleRuns: vi.fn(async () => 3),
  };
}

describe("monitor scheduling processor", () => {
  it("routes ticks and dispatch jobs to the scheduling service", async () => {
    const scheduling = schedulingFake();
    const process = createMonitorSchedulingProcessor({
      scheduling,
      logger: noopLogger,
      batchSize: 50,
    });

    expect(await process(job(JOB_NAMES.scheduleDueMonitors, {}))).toEqual({
      scheduled: 2,
      failed: 0,
    });
    expect(scheduling.scheduleDueMonitors).toHaveBeenCalledWith(50);

    const payload = { workspaceId: WS, monitorId: WS, trigger: "manual" };
    await process(job(JOB_NAMES.dispatchMonitorRun, payload));
    expect(scheduling.dispatchMonitorRun).toHaveBeenCalledWith(payload);
  });

  it("fails invalid payloads and unknown jobs permanently (no retries)", async () => {
    const process = createMonitorSchedulingProcessor({
      scheduling: schedulingFake(),
      logger: noopLogger,
    });
    await expect(
      process(
        job(JOB_NAMES.dispatchMonitorRun, { workspaceId: "x", monitorId: WS, trigger: "manual" }),
      ),
    ).rejects.toBeInstanceOf(UnrecoverableError);
    await expect(process(job("mine-bitcoin", {}))).rejects.toBeInstanceOf(UnrecoverableError);
    await expect(process(job(JOB_NAMES.failStaleRuns, {}))).rejects.toThrow(
      /not handled by this queue/,
    );
  });

  it("lets service errors propagate so BullMQ retries them", async () => {
    const scheduling = schedulingFake();
    scheduling.scheduleDueMonitors.mockRejectedValueOnce(new Error("db down"));
    const process = createMonitorSchedulingProcessor({ scheduling, logger: noopLogger });
    const result = process(job(JOB_NAMES.scheduleDueMonitors, {}));
    await expect(result).rejects.toThrow("db down");
    await expect(result).rejects.not.toBeInstanceOf(UnrecoverableError);
  });
});

describe("maintenance processor", () => {
  it("fails stale runs", async () => {
    const process = createMaintenanceProcessor({ scheduling: schedulingFake() });
    expect(await process(job(JOB_NAMES.failStaleRuns, {}))).toEqual({ failedRuns: 3 });
  });
});

describe("health", () => {
  it("reports ok only when every check passes", async () => {
    expect(
      await evaluateHealth({ database: async () => true, redis: async () => true }, false),
    ).toEqual({
      status: "ok",
      checks: { database: "ok", redis: "ok" },
    });
    const degraded = await evaluateHealth(
      {
        database: async () => true,
        redis: async () => {
          throw new Error("ECONNREFUSED 10.0.0.1:6379");
        },
      },
      false,
    );
    expect(degraded).toEqual({ status: "degraded", checks: { database: "ok", redis: "failing" } });
    expect(JSON.stringify(degraded)).not.toContain("10.0.0.1");
  });

  it("reports shutting_down while stopping", async () => {
    expect((await evaluateHealth({}, true)).status).toBe("shutting_down");
  });
});
