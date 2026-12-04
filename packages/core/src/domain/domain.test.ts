import { describe, expect, it } from "vitest";
import { isLeadStatusChange } from "./lead-status";
import {
  hasSearchTerms,
  initialNextRunAt,
  nextRunAfterDispatch,
  rescheduleForInterval,
} from "./monitor-schedule";
import { startOfDayInTimeZone } from "./time";

const NOW = new Date("2026-12-04T10:00:00.000Z");

describe("monitor schedule", () => {
  it("makes new active monitors due now and paused ones never", () => {
    expect(initialNextRunAt(true, NOW)).toEqual(NOW);
    expect(initialNextRunAt(false, NOW)).toBeNull();
  });

  it("schedules the next run one interval after dispatch", () => {
    expect(nextRunAfterDispatch({ isActive: true, pollingIntervalMinutes: 15 }, NOW)).toEqual(
      new Date("2026-12-04T10:15:00.000Z"),
    );
    expect(nextRunAfterDispatch({ isActive: false, pollingIntervalMinutes: 15 }, NOW)).toBeNull();
  });

  it("anchors interval changes to the last run, never in the past", () => {
    const lastRun = new Date("2026-12-04T09:30:00.000Z");
    expect(rescheduleForInterval(lastRun, 60, NOW)).toEqual(new Date("2026-12-04T10:30:00.000Z"));
    expect(rescheduleForInterval(lastRun, 15, NOW)).toEqual(NOW);
    expect(rescheduleForInterval(null, 60, NOW)).toEqual(NOW);
  });

  it("requires keywords or a boolean query", () => {
    expect(hasSearchTerms({ keywords: [], booleanQuery: null })).toBe(false);
    expect(hasSearchTerms({ keywords: [], booleanQuery: "  " })).toBe(false);
    expect(hasSearchTerms({ keywords: ["crm"], booleanQuery: null })).toBe(true);
  });
});

describe("lead status", () => {
  it("treats setting the same status as no change", () => {
    expect(isLeadStatusChange("new", "new")).toBe(false);
    expect(isLeadStatusChange("dismissed", "new")).toBe(true);
    expect(isLeadStatusChange("new", "won")).toBe(true);
  });
});

describe("startOfDayInTimeZone", () => {
  it.each([
    ["UTC", "2026-12-04T10:00:00.000Z", "2026-12-04T00:00:00.000Z"],
    ["Asia/Kolkata", "2026-12-04T10:00:00.000Z", "2026-12-03T18:30:00.000Z"],
    ["Asia/Kolkata", "2026-12-03T20:00:00.000Z", "2026-12-03T18:30:00.000Z"],
    ["America/Los_Angeles", "2026-12-04T05:00:00.000Z", "2026-12-03T08:00:00.000Z"],
    // DST start in the US (2026-03-08): midnight is still PST (UTC-8).
    ["America/New_York", "2026-03-08T15:00:00.000Z", "2026-03-08T05:00:00.000Z"],
    // Unknown zones fall back to UTC.
    ["Mars/Olympus", "2026-12-04T10:00:00.000Z", "2026-12-04T00:00:00.000Z"],
  ])("%s at %s starts at %s", (zone, now, expected) => {
    expect(startOfDayInTimeZone(new Date(now), zone).toISOString()).toBe(expected);
  });
});
