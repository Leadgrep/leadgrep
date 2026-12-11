import { describe, expect, it } from "vitest";
import {
  connectProviderSchema,
  createMonitorSchema,
  createProjectSchema,
  createWorkspaceSchema,
  leadListQuerySchema,
  saveWorkspaceAISchema,
  slugify,
  updateLeadSchema,
  updateMonitorSchema,
  updateProjectSchema,
  updateUserSettingsSchema,
} from "./index";

const PROJECT_ID = "6f1c1f9e-3b8a-4d7e-9c2a-1b2c3d4e5f60";

describe("createProjectSchema", () => {
  it("applies defaults and normalizes optional text to null", () => {
    const result = createProjectSchema.parse({ name: "  Mailflow  ", description: "   " });
    expect(result).toMatchObject({
      name: "Mailflow",
      website: null,
      description: null,
      keywords: [],
      competitors: [],
    });
  });

  it("assumes https for bare domains and rejects non-http protocols", () => {
    expect(createProjectSchema.parse({ name: "A", website: "example.com" }).website).toBe(
      "https://example.com",
    );
    expect(
      createProjectSchema.safeParse({ name: "A", website: "javascript:alert(1)" }).success,
    ).toBe(false);
    expect(createProjectSchema.safeParse({ name: "A", website: "ftp://example.com" }).success).toBe(
      false,
    );
  });

  it("trims, drops blanks and de-duplicates keywords case-insensitively", () => {
    const result = createProjectSchema.parse({
      name: "A",
      keywords: [" email ", "Email", "", "newsletter"],
    });
    expect(result.keywords).toEqual(["email", "newsletter"]);
  });

  it("requires a name", () => {
    expect(createProjectSchema.safeParse({ name: "  " }).success).toBe(false);
  });
});

describe("updateProjectSchema", () => {
  it("does not inject defaults for omitted fields", () => {
    expect(updateProjectSchema.parse({ name: "Renamed" })).toEqual({ name: "Renamed" });
  });

  it("rejects an empty update", () => {
    expect(updateProjectSchema.safeParse({}).success).toBe(false);
  });
});

describe("createMonitorSchema", () => {
  const base = { name: "Email tools", projectId: PROJECT_ID, platforms: ["hackernews"] };

  it("requires keywords or a boolean query", () => {
    expect(createMonitorSchema.safeParse(base).success).toBe(false);
    expect(
      createMonitorSchema.safeParse({ ...base, keywords: ["mailchimp alternative"] }).success,
    ).toBe(true);
    expect(
      createMonitorSchema.safeParse({ ...base, booleanQuery: '"email tool" AND recommend' })
        .success,
    ).toBe(true);
  });

  it("applies defaults and de-duplicates platforms", () => {
    const result = createMonitorSchema.parse({
      ...base,
      keywords: ["crm"],
      platforms: ["hackernews", "HackerNews", "reddit"],
    });
    expect(result.platforms).toEqual(["hackernews", "reddit"]);
    expect(result.pollingIntervalMinutes).toBe(60);
    expect(result.isActive).toBe(true);
  });

  it("only accepts supported polling intervals", () => {
    expect(
      createMonitorSchema.safeParse({ ...base, keywords: ["x"], pollingIntervalMinutes: 7 })
        .success,
    ).toBe(false);
  });

  it("rejects a non-uuid project id and malformed provider ids", () => {
    expect(
      createMonitorSchema.safeParse({ ...base, keywords: ["x"], projectId: "1" }).success,
    ).toBe(false);
    expect(
      createMonitorSchema.safeParse({ ...base, keywords: ["x"], platforms: ["../etc"] }).success,
    ).toBe(false);
  });

  it("update does not reset isActive", () => {
    expect(updateMonitorSchema.parse({ name: "New" })).toEqual({ name: "New" });
  });
});

describe("lead schemas", () => {
  it("validates status updates", () => {
    expect(updateLeadSchema.safeParse({ status: "won" }).success).toBe(true);
    expect(updateLeadSchema.safeParse({ status: "archived" }).success).toBe(false);
  });

  it("parses inbox query strings", () => {
    const query = leadListQuerySchema.parse({
      page: "2",
      providers: "hackernews,reddit",
      statuses: ["new", "contacted"],
      minScore: "7",
      sort: "score",
    });
    expect(query).toMatchObject({
      page: 2,
      pageSize: 25,
      providers: ["hackernews", "reddit"],
      statuses: ["new", "contacted"],
      minScore: 7,
      sort: "score",
    });
  });

  it("defaults to empty filters and newest-first", () => {
    expect(leadListQuerySchema.parse({})).toMatchObject({
      page: 1,
      providers: [],
      statuses: [],
      sort: "newest",
    });
  });

  it("sorts one run's leads by highest intent unless a sort is given", () => {
    const runId = "7f1c2a9e-3b4d-4e5f-8a6b-1c2d3e4f5a6b";
    expect(leadListQuerySchema.parse({ runId }).sort).toBe("score");
    expect(leadListQuerySchema.parse({ runId, sort: "" }).sort).toBe("score");
    expect(leadListQuerySchema.parse({ runId, sort: "newest" }).sort).toBe("newest");
  });

  it("rejects out-of-range scores, page sizes and inverted score ranges", () => {
    expect(leadListQuerySchema.safeParse({ minScore: "11" }).success).toBe(false);
    // The inbox form sends every field: empty ones ("Any", "All projects") count as unset.
    expect(
      leadListQuerySchema.parse({
        search: "",
        minScore: "5",
        statuses: "",
        projectId: "",
        monitorId: " ",
        maxScore: "",
        sort: "",
        page: "",
      }),
    ).toEqual({ page: 1, pageSize: 25, providers: [], statuses: [], minScore: 5, sort: "newest" });
    expect(leadListQuerySchema.safeParse({ pageSize: "500" }).success).toBe(false);
    expect(leadListQuerySchema.safeParse({ minScore: "8", maxScore: "3" }).success).toBe(false);
  });
});

describe("connectProviderSchema", () => {
  it("requires an api key and defaults configuration", () => {
    expect(connectProviderSchema.safeParse({ apiKey: " " }).success).toBe(false);
    expect(connectProviderSchema.parse({ apiKey: "key" })).toEqual({
      apiKey: "key",
      configuration: {},
    });
  });
});

describe("workspace schemas", () => {
  it("validates slugs", () => {
    expect(createWorkspaceSchema.safeParse({ name: "Acme", slug: "acme-inc" }).success).toBe(true);
    expect(createWorkspaceSchema.safeParse({ name: "Acme", slug: "Acme Inc!" }).success).toBe(
      false,
    );
  });

  it("slugifies names", () => {
    expect(slugify("Café Société, Inc.")).toBe("cafe-societe-inc");
    expect(slugify("!!")).toBe("workspace");
  });

  it("validates IANA timezones", () => {
    expect(updateUserSettingsSchema.safeParse({ timezone: "Asia/Kolkata" }).success).toBe(true);
    expect(updateUserSettingsSchema.safeParse({ timezone: "Mars/Olympus" }).success).toBe(false);
  });
});

describe("saveWorkspaceAISchema", () => {
  it("trims the key and treats an empty model as the default", () => {
    expect(
      saveWorkspaceAISchema.parse({
        provider: "gemini",
        apiKey: "  AIza-test-key-123 ",
        model: " ",
      }),
    ).toEqual({ provider: "gemini", apiKey: "AIza-test-key-123", model: null });
    expect(
      saveWorkspaceAISchema.parse({
        provider: "openai",
        apiKey: "sk-test-key",
        model: "gpt-5.4-mini",
      }).model,
    ).toBe("gpt-5.4-mini");
  });

  it("rejects unknown providers, short keys and model ids that are not plain ids", () => {
    expect(
      saveWorkspaceAISchema.safeParse({ provider: "claude", apiKey: "sk-test-key" }).success,
    ).toBe(false);
    expect(saveWorkspaceAISchema.safeParse({ provider: "gemini", apiKey: "abc" }).success).toBe(
      false,
    );
    for (const model of ["../models/x", "gemini flash", "models/gemini?key=1"]) {
      expect(
        saveWorkspaceAISchema.safeParse({ provider: "gemini", apiKey: "AIza-test-key", model })
          .success,
      ).toBe(false);
    }
  });
});
