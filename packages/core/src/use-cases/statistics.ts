import {
  HIGH_INTENT_THRESHOLD,
  LEAD_TREND_DAYS,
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
      const now = clock.now();
      const todayStart = startOfDayInTimeZone(now, options.timezone ?? "UTC");
      const days = trendDays(now);
      const [leadStats, activeMonitors, recentRuns] = await Promise.all([
        statistics.getLeadStatistics(workspaceId, {
          todayStart,
          trendStart: new Date(`${days[0]}T00:00:00.000Z`),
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

      const daily = new Map(leadStats.dailyCounts.map((entry) => [entry.day, entry]));
      const leadsByDay = days.map((day) => daily.get(day) ?? { day, count: 0, highIntent: 0 });

      return {
        totalLeads: leadStats.totalLeads,
        highIntentLeads: leadStats.highIntentLeads,
        leadsToday: leadStats.leadsToday,
        activeMonitors,
        leadsByProvider: leadStats.leadsByProvider,
        leadsByStatus: leadStats.leadsByStatus,
        scoreDistribution,
        leadsByDay,
        unscoredLeads: leadStats.unscoredLeads,
        recentRuns,
      };
    },
  };
}

/** The last `LEAD_TREND_DAYS` UTC days ending today, oldest first, as `YYYY-MM-DD`. */
function trendDays(now: Date): string[] {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Array.from({ length: LEAD_TREND_DAYS }, (_, index) =>
    new Date(today - (LEAD_TREND_DAYS - 1 - index) * 86_400_000).toISOString().slice(0, 10),
  );
}

export type StatisticsService = ReturnType<typeof createStatisticsService>;
