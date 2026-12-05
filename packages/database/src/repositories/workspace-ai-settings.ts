import type { WorkspaceAISettingsRepository } from "@leadgrep/core";
import { eq, sql } from "drizzle-orm";
import type { DatabaseExecutor } from "../client";
import { workspaceAISettings } from "../schema/ai";

/** Stores ciphertext only: the key is encrypted in the core service before it reaches this layer. */
export function createWorkspaceAISettingsRepository(
  db: DatabaseExecutor,
): WorkspaceAISettingsRepository {
  return {
    async find(workspaceId) {
      const [row] = await db
        .select()
        .from(workspaceAISettings)
        .where(eq(workspaceAISettings.workspaceId, workspaceId))
        .limit(1);
      return row ?? null;
    },

    async upsert(record) {
      const values = {
        provider: record.provider,
        model: record.model,
        encryptedApiKey: record.encryptedApiKey,
        verifiedAt: record.verifiedAt,
      };
      const [row] = await db
        .insert(workspaceAISettings)
        .values({ workspaceId: record.workspaceId, ...values })
        .onConflictDoUpdate({
          target: workspaceAISettings.workspaceId,
          set: { ...values, updatedAt: sql`now()` },
        })
        .returning();
      return row!;
    },

    async delete(workspaceId) {
      const deleted = await db
        .delete(workspaceAISettings)
        .where(eq(workspaceAISettings.workspaceId, workspaceId))
        .returning({ id: workspaceAISettings.id });
      return deleted.length > 0;
    },
  };
}
