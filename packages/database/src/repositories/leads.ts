import type { LeadRepository } from "@leadgrep/core";
import type { LeadSortField } from "@leadgrep/types";
import { and, desc, eq, gte, ilike, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import type { DatabaseExecutor } from "../client";
import { leads } from "../schema/leads";
import { chunk, escapeLike, paginate } from "./helpers";

/** Rows per INSERT statement (keeps well below PostgreSQL's bind-parameter limit). */
const INSERT_BATCH_SIZE = 200;

function orderFor(sort: LeadSortField): SQL[] {
  switch (sort) {
    case "score":
      return [sql`${leads.intentScore} DESC NULLS LAST`, desc(leads.discoveredAt), desc(leads.id)];
    case "published":
      return [sql`${leads.publishedAt} DESC NULLS LAST`, desc(leads.id)];
    case "newest":
      return [desc(leads.discoveredAt), desc(leads.id)];
  }
}

export function createLeadRepository(db: DatabaseExecutor): LeadRepository {
  const scoped = (workspaceId: string, leadId: string) =>
    and(eq(leads.id, leadId), eq(leads.workspaceId, workspaceId));

  return {
    async insertMany(newLeads) {
      const inserted = [];
      for (const batch of chunk(newLeads, INSERT_BATCH_SIZE)) {
        const rows = await db
          .insert(leads)
          .values(batch)
          .onConflictDoNothing({ target: [leads.projectId, leads.provider, leads.externalId] })
          .returning();
        inserted.push(...rows);
      }
      return inserted;
    },

    async findExistingExternalIds(projectId, provider, externalIds) {
      if (externalIds.length === 0) return new Set();
      const rows = await db
        .select({ externalId: leads.externalId })
        .from(leads)
        .where(
          and(
            eq(leads.projectId, projectId),
            eq(leads.provider, provider),
            inArray(leads.externalId, externalIds),
          ),
        );
      return new Set(rows.map((row) => row.externalId));
    },

    async findById(workspaceId, leadId) {
      const [row] = await db.select().from(leads).where(scoped(workspaceId, leadId)).limit(1);
      return row ?? null;
    },

    list(workspaceId, filters, sort, page) {
      const conditions: SQL[] = [eq(leads.workspaceId, workspaceId)];
      if (filters.search) {
        const pattern = `%${escapeLike(filters.search)}%`;
        conditions.push(
          or(
            ilike(leads.title, pattern),
            ilike(leads.content, pattern),
            ilike(leads.authorName, pattern),
            ilike(leads.authorHandle, pattern),
          )!,
        );
      }
      if (filters.providers?.length) conditions.push(inArray(leads.provider, filters.providers));
      if (filters.statuses?.length) conditions.push(inArray(leads.status, filters.statuses));
      if (filters.projectId) conditions.push(eq(leads.projectId, filters.projectId));
      if (filters.monitorId) conditions.push(eq(leads.monitorId, filters.monitorId));
      if (filters.runId) conditions.push(eq(leads.monitorRunId, filters.runId));
      if (filters.minScore !== undefined) conditions.push(gte(leads.intentScore, filters.minScore));
      if (filters.maxScore !== undefined) conditions.push(lte(leads.intentScore, filters.maxScore));
      const where = and(...conditions);

      return paginate(
        page,
        (limit, offset) =>
          db
            .select()
            .from(leads)
            .where(where)
            .orderBy(...orderFor(sort))
            .limit(limit)
            .offset(offset),
        () => db.$count(leads, where),
      );
    },

    async updateStatus(workspaceId, leadId, status) {
      const [row] = await db
        .update(leads)
        .set({ status })
        .where(scoped(workspaceId, leadId))
        .returning();
      return row ?? null;
    },

    async setSuggestedReply(workspaceId, leadId, reply) {
      const [row] = await db
        .update(leads)
        .set({ suggestedReply: reply })
        .where(scoped(workspaceId, leadId))
        .returning();
      return row ?? null;
    },
  };
}
