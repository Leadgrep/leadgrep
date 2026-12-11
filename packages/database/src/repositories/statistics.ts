import type { StatisticsRepository } from "@leadgrep/core";
import type { LeadStatus } from "@leadgrep/types";
import { and, asc, desc, eq, gte, isNotNull, sql } from "drizzle-orm";
import type { DatabaseExecutor } from "../client";
import { leads } from "../schema/leads";
import { monitorRuns, monitors } from "../schema/monitors";

export function createStatisticsRepository(db: DatabaseExecutor): StatisticsRepository {
  return {
    async getLeadStatistics(workspaceId, query) {
      const inWorkspace = eq(leads.workspaceId, workspaceId);

      const utcDay = sql<string>`to_char(${leads.discoveredAt} at time zone 'UTC', 'YYYY-MM-DD')`;
      const [totals, byProvider, byStatus, byScore, byDay] = await Promise.all([
        db
          .select({
            total: sql<number>`count(*)`.mapWith(Number),
            highIntent:
              sql<number>`count(*) filter (where ${leads.intentScore} >= ${query.highIntentThreshold})`.mapWith(
                Number,
              ),
            today:
              sql<number>`count(*) filter (where ${leads.discoveredAt} >= ${query.todayStart.toISOString()})`.mapWith(
                Number,
              ),
            unscored: sql<number>`count(*) filter (where ${leads.intentScore} is null)`.mapWith(
              Number,
            ),
          })
          .from(leads)
          .where(inWorkspace),
        db
          .select({ provider: leads.provider, count: sql<number>`count(*)`.mapWith(Number) })
          .from(leads)
          .where(inWorkspace)
          .groupBy(leads.provider)
          .orderBy(desc(sql`count(*)`)),
        db
          .select({ status: leads.status, count: sql<number>`count(*)`.mapWith(Number) })
          .from(leads)
          .where(inWorkspace)
          .groupBy(leads.status),
        db
          .select({ score: leads.intentScore, count: sql<number>`count(*)`.mapWith(Number) })
          .from(leads)
          .where(and(inWorkspace, isNotNull(leads.intentScore)))
          .groupBy(leads.intentScore),
        db
          .select({
            day: utcDay,
            count: sql<number>`count(*)`.mapWith(Number),
            highIntent:
              sql<number>`count(*) filter (where ${leads.intentScore} >= ${query.highIntentThreshold})`.mapWith(
                Number,
              ),
          })
          .from(leads)
          .where(and(inWorkspace, gte(leads.discoveredAt, query.trendStart)))
          .groupBy(utcDay)
          .orderBy(asc(utcDay)),
      ]);

      const row = totals[0];
      return {
        totalLeads: row?.total ?? 0,
        highIntentLeads: row?.highIntent ?? 0,
        leadsToday: row?.today ?? 0,
        unscoredLeads: row?.unscored ?? 0,
        leadsByProvider: byProvider,
        leadsByStatus: byStatus as { status: LeadStatus; count: number }[],
        scoreCounts: byScore.map((entry) => ({ score: entry.score ?? 0, count: entry.count })),
        dailyCounts: byDay,
      };
    },

    async getRecentRuns(workspaceId, limit) {
      const rows = await db
        .select({ run: monitorRuns, monitorName: monitors.name })
        .from(monitorRuns)
        .innerJoin(monitors, eq(monitors.id, monitorRuns.monitorId))
        .where(eq(monitorRuns.workspaceId, workspaceId))
        .orderBy(desc(monitorRuns.startedAt), desc(monitorRuns.id))
        .limit(limit);
      return rows.map((row) => ({ ...row.run, monitorName: row.monitorName }));
    },
  };
}
