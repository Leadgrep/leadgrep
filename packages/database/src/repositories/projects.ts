import type { ProjectRepository } from "@leadgrep/core";
import { and, desc, eq } from "drizzle-orm";
import type { DatabaseExecutor } from "../client";
import { projects } from "../schema/projects";
import { paginate } from "./helpers";

export function createProjectRepository(db: DatabaseExecutor): ProjectRepository {
  const scoped = (workspaceId: string, projectId: string) =>
    and(eq(projects.id, projectId), eq(projects.workspaceId, workspaceId));

  return {
    async create(workspaceId, input) {
      const [row] = await db
        .insert(projects)
        .values({ ...input, workspaceId })
        .returning();
      return row!;
    },

    async findById(workspaceId, projectId) {
      const [row] = await db.select().from(projects).where(scoped(workspaceId, projectId)).limit(1);
      return row ?? null;
    },

    list(workspaceId, page) {
      const where = eq(projects.workspaceId, workspaceId);
      return paginate(
        page,
        (limit, offset) =>
          db
            .select()
            .from(projects)
            .where(where)
            .orderBy(desc(projects.createdAt), desc(projects.id))
            .limit(limit)
            .offset(offset),
        () => db.$count(projects, where),
      );
    },

    async update(workspaceId, projectId, input) {
      const [row] = await db
        .update(projects)
        .set(input)
        .where(scoped(workspaceId, projectId))
        .returning();
      return row ?? null;
    },

    async delete(workspaceId, projectId) {
      const deleted = await db
        .delete(projects)
        .where(scoped(workspaceId, projectId))
        .returning({ id: projects.id });
      return deleted.length > 0;
    },
  };
}
