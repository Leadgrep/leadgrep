import { describe, expect, it } from "vitest";
import { formatInterval, scoreTone, textOrNull, toList } from "./format";
import { safeRedirectPath } from "./safe-redirect";

describe("safeRedirectPath", () => {
  it("accepts same-site paths and rejects open redirects", () => {
    expect(safeRedirectPath("/w/acme/leads?minScore=7")).toBe("/w/acme/leads?minScore=7");
    const unsafe = [
      null,
      "",
      "//evil.example",
      String.raw`/\evil.example`,
      "/\t/evil.example",
      "/\n/evil.example",
      "https://evil.example",
      "javascript:alert(1)",
    ];
    for (const value of unsafe) {
      expect(safeRedirectPath(value)).toBe("/w");
    }
  });
});

describe("form helpers", () => {
  it("splits textarea lists on lines and commas", () => {
    expect(toList("crm alternative\n  customer database , \n\nhubspot")).toEqual([
      "crm alternative",
      "customer database",
      "hubspot",
    ]);
    expect(toList(null)).toEqual([]);
    expect(textOrNull("   ")).toBeNull();
    expect(textOrNull(" hi ")).toBe("hi");
  });

  it("formats intervals and score tones", () => {
    expect([15, 60, 180, 1440].map(formatInterval)).toEqual([
      "Every 15 min",
      "Every hour",
      "Every 3 hours",
      "Every day",
    ]);
    expect(scoreTone(9)).toContain("emerald");
    expect(scoreTone(null)).toContain("muted");
  });
});
