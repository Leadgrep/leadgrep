import type { MonitorRepository } from "@leadgrep/core";
import { and, asc, desc, eq, lte, type SQL } from "drizzle-orm";
import type { DatabaseExecutor } from "../client";
import { monitors } from "../schema/monitors";
import { paginate } from "./helpers";

export function createMonitorRepository(db: DatabaseExecutor): MonitorRepository {
  const scoped = (workspaceId: string, monitorId: string) =>
    and(eq(monitors.id, monitorId), eq(monitors.workspaceId, workspaceId));

  return {
    async create(workspaceId, values) {
      const [row] = await db
        .insert(monitors)
        .values({ ...values, workspaceId })
        .returning();
      return row!;
    },

    async findById(workspaceId, monitorId) {
      const [row] = await db.select().from(monitors).where(scoped(workspaceId, monitorId)).limit(1);
      return row ?? null;
    },

    list(workspaceId, filters, page) {
      const conditions: SQL[] = [eq(monitors.workspaceId, workspaceId)];
      if (filters.projectId) conditions.push(eq(monitors.projectId, filters.projectId));
      if (filters.isActive !== undefined) conditions.push(eq(monitors.isActive, filters.isActive));
      const where = and(...conditions);
      return paginate(
        page,
        (limit, offset) =>
          db
            .select()
            .from(monitors)
            .where(where)
            .orderBy(desc(monitors.createdAt), desc(monitors.id))
            .limit(limit)
            .offset(offset),
        () => db.$count(monitors, where),
      );
    },

    async update(workspaceId, monitorId, changes) {
      const [row] = await db
        .update(monitors)
        .set(changes)
        .where(scoped(workspaceId, monitorId))
        .returning();
      return row ?? null;
    },

    async delete(workspaceId, monitorId) {
      const deleted = await db
        .delete(monitors)
        .where(scoped(workspaceId, monitorId))
        .returning({ id: monitors.id });
      return deleted.length > 0;
    },

    findDue(now, limit) {
      return db
        .select()
        .from(monitors)
        .where(and(eq(monitors.isActive, true), lte(monitors.nextRunAt, now)))
        .orderBy(asc(monitors.nextRunAt))
        .limit(limit);
    },

    async recordRunScheduled(workspaceId, monitorId, schedule) {
      await db
        .update(monitors)
        .set({ lastRunAt: schedule.lastRunAt, nextRunAt: schedule.nextRunAt })
        .where(scoped(workspaceId, monitorId));
    },

    countActive(workspaceId) {
      return db.$count(
        monitors,
        and(eq(monitors.workspaceId, workspaceId), eq(monitors.isActive, true)),
      );
    },
  };
}
