import type { LeadStatus } from "./lead";
import type { MonitorRun } from "./monitor";
import type { ProviderId } from "./provider";

/** Dashboard metrics for one workspace. Every value comes from stored data. */
export interface DiscoveryStatistics {
  totalLeads: number;
  /** Leads with intentScore >= HIGH_INTENT_THRESHOLD. */
  highIntentLeads: number;
  /** Leads discovered since local midnight in the requested timezone. */
  leadsToday: number;
  activeMonitors: number;
  leadsByProvider: { provider: ProviderId; count: number }[];
  leadsByStatus: { status: LeadStatus; count: number }[];
  /** One entry per score 1–10 (zero-filled). */
  scoreDistribution: { score: number; count: number }[];
  unscoredLeads: number;
  recentRuns: (MonitorRun & { monitorName: string })[];
}

export interface LeadStatisticsQuery {
  /** Start of "today" for `leadsToday`. */
  todayStart: Date;
  highIntentThreshold: number;
}

export type MonitorRunWithMonitor = MonitorRun & { monitorName: string };
