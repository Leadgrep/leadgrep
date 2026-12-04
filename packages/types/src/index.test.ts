import { describe, expect, it } from "vitest";
import {
  BUILTIN_PROVIDER_IDS,
  INTENT_CATEGORIES,
  LEAD_STATUSES,
  MAX_INTENT_SCORE,
  MIN_INTENT_SCORE,
  POLLING_INTERVALS_MINUTES,
  WORKSPACE_ROLES,
} from "./index";

describe("@leadgrep/types enumerations", () => {
  it("defines the lead statuses from the product spec", () => {
    expect(LEAD_STATUSES).toEqual(["new", "contacted", "replied", "qualified", "won", "dismissed"]);
  });

  it("defines the six intent categories", () => {
    expect(INTENT_CATEGORIES).toHaveLength(6);
    expect(INTENT_CATEGORIES).toContain("irrelevant");
  });

  it("has a 1–10 intent score range", () => {
    expect([MIN_INTENT_SCORE, MAX_INTENT_SCORE]).toEqual([1, 10]);
  });

  it("orders workspace roles from most to least privileged", () => {
    expect(WORKSPACE_ROLES[0]).toBe("owner");
  });

  it("uses ascending, unique polling intervals", () => {
    const sorted = [...POLLING_INTERVALS_MINUTES].sort((a, b) => a - b);
    expect(POLLING_INTERVALS_MINUTES).toEqual(sorted);
    expect(new Set(POLLING_INTERVALS_MINUTES).size).toBe(POLLING_INTERVALS_MINUTES.length);
  });

  it("includes Hacker News and the mock provider", () => {
    expect(BUILTIN_PROVIDER_IDS).toContain("hackernews");
    expect(BUILTIN_PROVIDER_IDS).toContain("mock");
  });
});
