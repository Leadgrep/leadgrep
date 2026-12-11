import type { JsonObject } from "@leadgrep/types";
import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  jsonb,
  pgTable,
  smallint,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, textArray, timestamptz, updatedAt } from "./_columns";
import { users } from "./auth";
import { intentCategory, leadEventType, leadStatus } from "./enums";
import { monitorRuns, monitors } from "./monitors";
import { projects } from "./projects";
import { workspaces } from "./workspaces";

export const leads = pgTable(
  "leads",
  {
    id: id(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    /** Kept when the monitor is deleted, so discovered leads are not lost. */
    monitorId: uuid("monitor_id").references(() => monitors.id, { onDelete: "set null" }),
    /** The run that discovered the lead; null for older leads or once the run is deleted. */
    monitorRunId: uuid("monitor_run_id").references(() => monitorRuns.id, {
      onDelete: "set null",
    }),
    provider: text("provider").notNull(),
    /** Stable id of the item within its provider. */
    externalId: text("external_id").notNull(),
    sourceUrl: text("source_url").notNull(),
    authorName: text("author_name"),
    authorHandle: text("author_handle"),
    authorProfileUrl: text("author_profile_url"),
    title: text("title"),
    content: text("content").notNull(),
    publishedAt: timestamptz("published_at"),
    discoveredAt: timestamptz("discovered_at").notNull().defaultNow(),
    intentScore: smallint("intent_score"),
    intentCategory: intentCategory("intent_category"),
    intentReason: text("intent_reason"),
    painPointSummary: text("pain_point_summary"),
    buyingSignals: textArray("buying_signals"),
    relevanceSummary: text("relevance_summary"),
    suggestedReply: text("suggested_reply"),
    status: leadStatus("status").notNull().default("new"),
    /** Provider-specific extras (subreddit, points, comment count…). */
    metadata: jsonb("metadata").$type<JsonObject>().notNull().default({}),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // Deduplication: a source item becomes at most one lead per project, regardless of
    // how many monitors in that project find it. Based on provider ids, not text matching.
    uniqueIndex("leads_project_provider_external_unique").on(t.projectId, t.provider, t.externalId),
    // The project must belong to the same workspace as the lead.
    foreignKey({
      name: "leads_project_workspace_fk",
      columns: [t.projectId, t.workspaceId],
      foreignColumns: [projects.id, projects.workspaceId],
    }).onDelete("cascade"),
    unique("leads_id_workspace_unique").on(t.id, t.workspaceId),
    check(
      "leads_intent_score_range_check",
      sql`${t.intentScore} IS NULL OR ${t.intentScore} BETWEEN 1 AND 10`,
    ),
    // Inbox access paths, always scoped by workspace.
    index("leads_workspace_discovered_idx").on(t.workspaceId, t.discoveredAt.desc()),
    index("leads_workspace_score_idx").on(t.workspaceId, t.intentScore.desc().nullsLast()),
    index("leads_workspace_published_idx").on(t.workspaceId, t.publishedAt.desc().nullsLast()),
    index("leads_workspace_status_idx").on(t.workspaceId, t.status),
    index("leads_workspace_provider_idx").on(t.workspaceId, t.provider),
    index("leads_project_id_idx").on(t.projectId),
    index("leads_monitor_id_idx").on(t.monitorId),
    index("leads_monitor_run_id_idx").on(t.monitorRunId),
  ],
);

export const leadEvents = pgTable(
  "lead_events",
  {
    id: id(),
    leadId: uuid("lead_id").notNull(),
    workspaceId: uuid("workspace_id").notNull(),
    /** Null for system events (e.g. discovery by the worker). */
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    eventType: leadEventType("event_type").notNull(),
    metadata: jsonb("metadata").$type<JsonObject>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      name: "lead_events_lead_workspace_fk",
      columns: [t.leadId, t.workspaceId],
      foreignColumns: [leads.id, leads.workspaceId],
    }).onDelete("cascade"),
    index("lead_events_lead_created_idx").on(t.leadId, t.createdAt),
    index("lead_events_workspace_id_idx").on(t.workspaceId),
  ],
);
