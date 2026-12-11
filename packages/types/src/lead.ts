import type { IntentCategory } from "./ai";
import type { Id, JsonObject } from "./common";
import type { ProviderId } from "./provider";

export const LEAD_STATUSES = [
  "new",
  "contacted",
  "replied",
  "qualified",
  "won",
  "dismissed",
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export interface Lead {
  id: Id;
  workspaceId: Id;
  projectId: Id;
  /** Null when the monitor that discovered the lead has since been deleted. */
  monitorId: Id | null;
  /** The monitor run that discovered the lead; null for leads found before runs were linked. */
  monitorRunId: Id | null;
  provider: ProviderId;
  externalId: string;
  sourceUrl: string;
  authorName: string | null;
  authorHandle: string | null;
  authorProfileUrl: string | null;
  title: string | null;
  content: string;
  publishedAt: Date | null;
  discoveredAt: Date;
  intentScore: number | null;
  intentCategory: IntentCategory | null;
  intentReason: string | null;
  painPointSummary: string | null;
  buyingSignals: string[];
  relevanceSummary: string | null;
  suggestedReply: string | null;
  status: LeadStatus;
  metadata: JsonObject;
  createdAt: Date;
  updatedAt: Date;
}

export const LEAD_EVENT_TYPES = [
  "created",
  "status_changed",
  "reply_generated",
  "enriched",
] as const;
export type LeadEventType = (typeof LEAD_EVENT_TYPES)[number];

export interface LeadEvent {
  id: Id;
  leadId: Id;
  workspaceId: Id;
  /** User who triggered the event; null for system events (worker). */
  actorUserId: Id | null;
  eventType: LeadEventType;
  metadata: JsonObject;
  createdAt: Date;
}

export const LEAD_SORT_FIELDS = ["score", "newest", "published"] as const;
export type LeadSortField = (typeof LEAD_SORT_FIELDS)[number];

export interface LeadFilters {
  search?: string;
  providers?: ProviderId[];
  projectId?: Id;
  monitorId?: Id;
  /** Only leads discovered by this monitor run. */
  runId?: Id;
  statuses?: LeadStatus[];
  minScore?: number;
  maxScore?: number;
}
