import type { ProviderCredentialRepository } from "@leadgrep/core";
import { and, asc, eq, sql } from "drizzle-orm";
import type { DatabaseExecutor } from "../client";
import { providerCredentials } from "../schema/providers";

/** Stores ciphertext only — encryption happens in the core service before reaching this layer. */
export function createProviderCredentialRepository(
  db: DatabaseExecutor,
): ProviderCredentialRepository {
  const scoped = (workspaceId: string, provider: string) =>
    and(
      eq(providerCredentials.workspaceId, workspaceId),
      eq(providerCredentials.provider, provider),
    );

  return {
    async find(workspaceId, provider) {
      const [row] = await db
        .select()
        .from(providerCredentials)
        .where(scoped(workspaceId, provider))
        .limit(1);
      return row ?? null;
    },

    listForWorkspace(workspaceId) {
      return db
        .select()
        .from(providerCredentials)
        .where(eq(providerCredentials.workspaceId, workspaceId))
        .orderBy(asc(providerCredentials.provider));
    },

    async upsert(record) {
      const reset = {
        encryptedApiKey: record.encryptedApiKey,
        encryptedApiSecret: record.encryptedApiSecret,
        configuration: record.configuration,
        status: "unvalidated" as const,
        lastValidatedAt: null,
        lastValidationError: null,
      };
      const [row] = await db
        .insert(providerCredentials)
        .values({ workspaceId: record.workspaceId, provider: record.provider, ...reset })
        .onConflictDoUpdate({
          target: [providerCredentials.workspaceId, providerCredentials.provider],
          set: { ...reset, updatedAt: sql`now()` },
        })
        .returning();
      return row!;
    },

    async updateValidation(workspaceId, provider, result) {
      await db
        .update(providerCredentials)
        .set({
          status: result.status,
          lastValidationError: result.error,
          lastValidatedAt: result.validatedAt,
        })
        .where(scoped(workspaceId, provider));
    },

    async delete(workspaceId, provider) {
      const deleted = await db
        .delete(providerCredentials)
        .where(scoped(workspaceId, provider))
        .returning({ id: providerCredentials.id });
      return deleted.length > 0;
    },
  };
}
