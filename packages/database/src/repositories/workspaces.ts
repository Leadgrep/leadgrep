import { ConflictError, type WorkspaceRepository } from "@leadgrep/core";
import { eq } from "drizzle-orm";
import type { DatabaseExecutor } from "../client";
import { workspaceMembers, workspaces } from "../schema/workspaces";
import { PG_UNIQUE_VIOLATION, pgErrorCode } from "./helpers";

function slugConflict(error: unknown): never {
  if (pgErrorCode(error) === PG_UNIQUE_VIOLATION) {
    throw new ConflictError("This workspace URL is already taken");
  }
  throw error;
}

export function createWorkspaceRepository(db: DatabaseExecutor): WorkspaceRepository {
  return {
    async createWithOwner({ name, slug, ownerId }) {
      try {
        return await db.transaction(async (tx) => {
          const [workspace] = await tx
            .insert(workspaces)
            .values({ name, slug, ownerId })
            .returning();
          await tx
            .insert(workspaceMembers)
            .values({ workspaceId: workspace!.id, userId: ownerId, role: "owner" });
          return workspace!;
        });
      } catch (error) {
        return slugConflict(error);
      }
    },

    async findById(workspaceId) {
      const [row] = await db
        .select()
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId))
        .limit(1);
      return row ?? null;
    },

    async update(workspaceId, input) {
      try {
        const [row] = await db
          .update(workspaces)
          .set(input)
          .where(eq(workspaces.id, workspaceId))
          .returning();
        return row ?? null;
      } catch (error) {
        return slugConflict(error);
      }
    },

    async isSlugTaken(slug) {
      return (await db.$count(workspaces, eq(workspaces.slug, slug))) > 0;
    },
  };
}
