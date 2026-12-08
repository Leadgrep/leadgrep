import {
  POLLING_INTERVALS_MINUTES,
  type JsonObject,
  type PollingIntervalMinutes,
} from "@leadgrep/types";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, textArray, timestamptz, updatedAt } from "./_columns";
import { monitorRunStatus } from "./enums";
import { projects } from "./projects";
import { workspaces } from "./workspaces";

export const monitors = pgTable(
  "monitors",
  {
    id: id(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    keywords: textArray("keywords"),
    excludedKeywords: textArray("excluded_keywords"),
    matchKeywords: textArray("match_keywords"),
    /** Websites an open-web search is limited to. */
    domains: textArray("domains"),
    booleanQuery: text("boolean_query"),
    /** Provider ids (open-ended, validated by the provider registry). */
    platforms: textArray("platforms"),
    pollingIntervalMinutes: integer("polling_interval_minutes")
      .$type<PollingIntervalMinutes>()
      .notNull()
      .default(60),
    isActive: boolean("is_active").notNull().default(true),
    lastRunAt: timestamptz("last_run_at"),
    nextRunAt: timestamptz("next_run_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // The project must belong to the same workspace as the monitor.
    foreignKey({
      name: "monitors_project_workspace_fk",
      columns: [t.projectId, t.workspaceId],
      foreignColumns: [projects.id, projects.workspaceId],
    }).onDelete("cascade"),
    unique("monitors_id_workspace_unique").on(t.id, t.workspaceId),
    index("monitors_workspace_id_idx").on(t.workspaceId),
    index("monitors_project_id_idx").on(t.projectId),
    // Scheduler query: active monitors that are due.
    index("monitors_due_idx")
      .on(t.nextRunAt)
      .where(sql`${t.isActive} = true`),
    check(
      "monitors_polling_interval_check",
      sql.raw(`polling_interval_minutes IN (${POLLING_INTERVALS_MINUTES.join(", ")})`),
    ),
  ],
);

/** One execution of a monitor against one provider. */
export const monitorRuns = pgTable(
  "monitor_runs",
  {
    id: id(),
    monitorId: uuid("monitor_id").notNull(),
    workspaceId: uuid("workspace_id").notNull(),
    provider: text("provider").notNull(),
    status: monitorRunStatus("status").notNull().default("queued"),
    startedAt: timestamptz("started_at").notNull().defaultNow(),
    completedAt: timestamptz("completed_at"),
    postsFetched: integer("posts_fetched").notNull().default(0),
    postsFiltered: integer("posts_filtered").notNull().default(0),
    leadsCreated: integer("leads_created").notNull().default(0),
    errorMessage: text("error_message"),
    metadata: jsonb("metadata").$type<JsonObject>().notNull().default({}),
  },
  (t) => [
    foreignKey({
      name: "monitor_runs_monitor_workspace_fk",
      columns: [t.monitorId, t.workspaceId],
      foreignColumns: [monitors.id, monitors.workspaceId],
    }).onDelete("cascade"),
    index("monitor_runs_monitor_started_idx").on(t.monitorId, t.startedAt.desc()),
    index("monitor_runs_workspace_started_idx").on(t.workspaceId, t.startedAt.desc()),
    index("monitor_runs_status_idx").on(t.status),
    index("monitor_runs_provider_idx").on(t.provider),
  ],
);

/** Incremental-sync position per monitor and provider. */
export const discoveryCursors = pgTable(
  "discovery_cursors",
  {
    id: id(),
    monitorId: uuid("monitor_id")
      .notNull()
      .references(() => monitors.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    cursor: text("cursor"),
    lastSeenAt: timestamptz("last_seen_at"),
    updatedAt: updatedAt(),
  },
  (t) => [unique("discovery_cursors_monitor_provider_unique").on(t.monitorId, t.provider)],
);
