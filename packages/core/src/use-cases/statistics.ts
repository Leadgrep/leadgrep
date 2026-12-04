import {
  HIGH_INTENT_THRESHOLD,
  MAX_INTENT_SCORE,
  MIN_INTENT_SCORE,
  type DiscoveryStatistics,
  type Id,
} from "@leadgrep/types";
import { startOfDayInTimeZone } from "../domain/time";
import { systemClock } from "../interfaces/services";
import type { CoreDependencies } from "./dependencies";

export function createStatisticsService(deps: Pick<CoreDependencies, "repositories" | "clock">) {
  const { statistics, monitors } = deps.repositories;
  const clock = deps.clock ?? systemClock;

  return {
    /** Dashboard metrics. "Today" starts at local midnight in `timezone` (IANA name, default UTC). */
    async getDiscoveryStatistics(
      workspaceId: Id,
      options: { timezone?: string; recentRunsLimit?: number } = {},
    ): Promise<DiscoveryStatistics> {
      const todayStart = startOfDayInTimeZone(clock.now(), options.timezone ?? "UTC");
      const [leadStats, activeMonitors, recentRuns] = await Promise.all([
        statistics.getLeadStatistics(workspaceId, {
          todayStart,
          highIntentThreshold: HIGH_INTENT_THRESHOLD,
        }),
        monitors.countActive(workspaceId),
        statistics.getRecentRuns(workspaceId, options.recentRunsLimit ?? 10),
      ]);

      const counts = new Map(leadStats.scoreCounts.map((entry) => [entry.score, entry.count]));
      const scoreDistribution = [];
      for (let score = MIN_INTENT_SCORE; score <= MAX_INTENT_SCORE; score += 1) {
        scoreDistribution.push({ score, count: counts.get(score) ?? 0 });
      }

      return {
        totalLeads: leadStats.totalLeads,
        highIntentLeads: leadStats.highIntentLeads,
        leadsToday: leadStats.leadsToday,
        activeMonitors,
        leadsByProvider: leadStats.leadsByProvider,
        leadsByStatus: leadStats.leadsByStatus,
        scoreDistribution,
        unscoredLeads: leadStats.unscoredLeads,
        recentRuns,
      };
    },
  };
}

export type StatisticsService = ReturnType<typeof createStatisticsService>;
