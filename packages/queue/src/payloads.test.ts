import { describe, expect, it } from "vitest";
import { JOB_NAMES, QUEUE_NAMES } from "./definitions";
import { monitorRunDeduplicationId, providerSearchJobId } from "./discovery-queue";
import { InvalidJobPayloadError, isJobName, parseJobPayload } from "./payloads";

const WS = "8f0b6c1e-2a4d-4c7a-9b1e-3d5f7a9c0e21";
const MON = "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f";

describe("job payloads", () => {
  it("accepts valid payloads", () => {
    expect(
      parseJobPayload(JOB_NAMES.dispatchMonitorRun, {
        workspaceId: WS,
        monitorId: MON,
        trigger: "manual",
      }),
    ).toEqual({ workspaceId: WS, monitorId: MON, trigger: "manual" });
    expect(parseJobPayload(JOB_NAMES.scheduleDueMonitors, {})).toEqual({});
  });

  it("carries an optional backfill of 1 to 30 days", () => {
    const job = { workspaceId: WS, monitorId: MON, trigger: "manual", backfillDays: 30 } as const;
    expect(parseJobPayload(JOB_NAMES.dispatchMonitorRun, job)).toEqual(job);
    expect(
      parseJobPayload(JOB_NAMES.searchProvider, { ...job, runId: MON, provider: "linkedin" }),
    ).toMatchObject({ backfillDays: 30 });
    for (const backfillDays of [0, 31, 1.5]) {
      expect(() => parseJobPayload(JOB_NAMES.dispatchMonitorRun, { ...job, backfillDays })).toThrow(
        InvalidJobPayloadError,
      );
    }
  });

  it("rejects invalid ids, unknown fields and bad provider ids", () => {
    expect(() =>
      parseJobPayload(JOB_NAMES.dispatchMonitorRun, {
        workspaceId: "1",
        monitorId: MON,
        trigger: "manual",
      }),
    ).toThrow(InvalidJobPayloadError);
    expect(() =>
      parseJobPayload(JOB_NAMES.dispatchMonitorRun, {
        workspaceId: WS,
        monitorId: MON,
        trigger: "manual",
        extra: true,
      }),
    ).toThrow(/extra|Unrecognized/);
    expect(() =>
      parseJobPayload(JOB_NAMES.searchProvider, {
        workspaceId: WS,
        monitorId: MON,
        runId: MON,
        provider: "Reddit:../x",
        trigger: "scheduled",
      }),
    ).toThrow(InvalidJobPayloadError);
  });

  it("recognises job names", () => {
    expect(isJobName("dispatch-monitor-run")).toBe(true);
    expect(isJobName("toString")).toBe(false);
  });

  it("never uses ':' in queue names or job ids (BullMQ key separator)", () => {
    for (const name of [
      ...Object.values(QUEUE_NAMES),
      monitorRunDeduplicationId(MON),
      providerSearchJobId(MON),
    ]) {
      expect(name).not.toContain(":");
    }
  });
});
