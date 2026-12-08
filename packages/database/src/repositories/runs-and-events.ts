import type {
  DiscoveryCursorRepository,
  LeadEventRepository,
  MonitorRunRepository,
} from "@leadgrep/core";
import { and, asc, desc, eq, inArray, lt, sql, type SQL } from "drizzle-orm";
import type { DatabaseExecutor } from "../client";
import { leadEvents } from "../schema/leads";
import { discoveryCursors, monitorRuns } from "../schema/monitors";
import { paginate } from "./helpers";

export function createMonitorRunRepository(db: DatabaseExecutor): MonitorRunRepository {
  const scoped = (workspaceId: string, runId: string) =>
    and(eq(monitorRuns.id, runId), eq(monitorRuns.workspaceId, workspaceId));

  return {
    async create(run) {
      const [row] = await db
        .insert(monitorRuns)
        .values({
          monitorId: run.monitorId,
          workspaceId: run.workspaceId,
          provider: run.provider,
          status: run.status ?? "queued",
          errorMessage: run.errorMessage ?? null,
          completedAt: run.completedAt ?? null,
        })
        .returning();
      return row!;
    },

    async findById(workspaceId, runId) {
      const [row] = await db.select().from(monitorRuns).where(scoped(workspaceId, runId)).limit(1);
      return row ?? null;
    },

    async update(workspaceId, runId, changes) {
      const [row] = await db
        .update(monitorRuns)
        .set(changes)
        .where(scoped(workspaceId, runId))
        .returning();
      return row ?? null;
    },

    list(workspaceId, filters, page) {
      const conditions: SQL[] = [eq(monitorRuns.workspaceId, workspaceId)];
      if (filters.monitorId) conditions.push(eq(monitorRuns.monitorId, filters.monitorId));
      const where = and(...conditions);
      return paginate(
        page,
        (limit, offset) =>
          db
            .select()
            .from(monitorRuns)
            .where(where)
            .orderBy(desc(monitorRuns.startedAt), desc(monitorRuns.id))
            .limit(limit)
            .offset(offset),
        () => db.$count(monitorRuns, where),
      );
    },

    async failStale(startedBefore, errorMessage, completedAt) {
      const changed = await db
        .update(monitorRuns)
        .set({ status: "failed", errorMessage, completedAt })
        .where(
          and(
            inArray(monitorRuns.status, ["queued", "running"]),
            lt(monitorRuns.startedAt, startedBefore),
          ),
        )
        .returning({ id: monitorRuns.id });
      return changed.length;
    },
  };
}

export function createLeadEventRepository(db: DatabaseExecutor): LeadEventRepository {
  return {
    async record(event) {
      const [row] = await db
        .insert(leadEvents)
        .values({ ...event, metadata: event.metadata ?? {} })
        .returning();
      return row!;
    },

    async recordMany(events) {
      if (events.length === 0) return [];
      return db
        .insert(leadEvents)
        .values(events.map((event) => ({ ...event, metadata: event.metadata ?? {} })))
        .returning();
    },

    listForLead(workspaceId, leadId) {
      return db
        .select()
        .from(leadEvents)
        .where(and(eq(leadEvents.leadId, leadId), eq(leadEvents.workspaceId, workspaceId)))
        .orderBy(asc(leadEvents.createdAt), asc(leadEvents.id));
    },
  };
}

export function createDiscoveryCursorRepository(db: DatabaseExecutor): DiscoveryCursorRepository {
  return {
    async get(monitorId, provider) {
      const [row] = await db
        .select()
        .from(discoveryCursors)
        .where(
          and(eq(discoveryCursors.monitorId, monitorId), eq(discoveryCursors.provider, provider)),
        )
        .limit(1);
      return row ?? null;
    },

    async upsert(monitorId, provider, values) {
      await db
        .insert(discoveryCursors)
        .values({ monitorId, provider, ...values })
        .onConflictDoUpdate({
          target: [discoveryCursors.monitorId, discoveryCursors.provider],
          set: { ...values, updatedAt: sql`now()` },
        });
    },
  };
}
