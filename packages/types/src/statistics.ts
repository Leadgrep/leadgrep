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
  /** Leads discovered per UTC day, oldest first, the last `LEAD_TREND_DAYS` days (zero-filled). */
  leadsByDay: DailyLeadCount[];
  unscoredLeads: number;
  recentRuns: (MonitorRun & { monitorName: string })[];
}

/** Days shown in the dashboard's discovery trend. */
export const LEAD_TREND_DAYS = 14;

export interface DailyLeadCount {
  /** UTC calendar day, `YYYY-MM-DD`. */
  day: string;
  count: number;
  /** Of which `intentScore >= HIGH_INTENT_THRESHOLD`. */
  highIntent: number;
}

export interface LeadStatisticsQuery {
  /** Start of "today" for `leadsToday`. */
  todayStart: Date;
  /** Start (UTC midnight) of the first day counted in `dailyCounts`. */
  trendStart: Date;
  highIntentThreshold: number;
}

export type MonitorRunWithMonitor = MonitorRun & { monitorName: string };
