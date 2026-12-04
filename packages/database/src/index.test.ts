import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import {
  accounts,
  discoveryCursors,
  leadEvents,
  leads,
  monitorRuns,
  monitors,
  projects,
  providerCredentials,
  sessions,
  userSettings,
  users,
  verifications,
  workspaceMembers,
  workspaces,
} from "./index";

const allTables = {
  users,
  sessions,
  accounts,
  verifications,
  workspaces,
  workspaceMembers,
  userSettings,
  projects,
  monitors,
  monitorRuns,
  discoveryCursors,
  leads,
  leadEvents,
  providerCredentials,
};

describe("database schema", () => {
  it("defines every table from the specification", () => {
    expect(
      Object.values(allTables)
        .map((table) => getTableConfig(table).name)
        .sort(),
    ).toEqual([
      "accounts",
      "discovery_cursors",
      "lead_events",
      "leads",
      "monitor_runs",
      "monitors",
      "projects",
      "provider_credentials",
      "sessions",
      "user_settings",
      "users",
      "verifications",
      "workspace_members",
      "workspaces",
    ]);
  });

  it("deduplicates leads per project by provider identity", () => {
    const dedup = getTableConfig(leads).indexes.find(
      (index) => index.config.name === "leads_project_provider_external_unique",
    );
    expect(dedup?.config.unique).toBe(true);
    expect(dedup?.config.columns.map((column) => ("name" in column ? column.name : ""))).toEqual([
      "project_id",
      "provider",
      "external_id",
    ]);
  });

  it("pins workspace-scoped children to their parent's workspace", () => {
    const compositeFks = (table: Parameters<typeof getTableConfig>[0]) =>
      getTableConfig(table)
        .foreignKeys.map((fk) => fk.reference())
        .filter((ref) => ref.columns.length === 2)
        .map((ref) => ref.columns.map((column) => column.name));

    expect(compositeFks(leads)).toContainEqual(["project_id", "workspace_id"]);
    expect(compositeFks(monitors)).toContainEqual(["project_id", "workspace_id"]);
    expect(compositeFks(monitorRuns)).toContainEqual(["monitor_id", "workspace_id"]);
    expect(compositeFks(leadEvents)).toContainEqual(["lead_id", "workspace_id"]);
  });

  it("stores provider secrets only in encrypted columns", () => {
    const columns = getTableConfig(providerCredentials).columns.map((column) => column.name);
    expect(columns).toContain("encrypted_api_key");
    expect(columns).toContain("encrypted_api_secret");
    expect(
      columns.filter((name) => /key|secret/.test(name) && !name.startsWith("encrypted_")),
    ).toEqual([]);
  });

  it("uses Better Auth field names for auth tables", () => {
    expect(Object.keys(users)).toEqual(
      expect.arrayContaining([
        "id",
        "name",
        "email",
        "emailVerified",
        "image",
        "createdAt",
        "updatedAt",
      ]),
    );
    expect(Object.keys(sessions)).toEqual(
      expect.arrayContaining(["userId", "token", "expiresAt", "ipAddress", "userAgent"]),
    );
    expect(Object.keys(accounts)).toEqual(
      expect.arrayContaining(["accountId", "providerId", "password", "accessTokenExpiresAt"]),
    );
  });
});
