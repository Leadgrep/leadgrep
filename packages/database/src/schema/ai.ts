import type { AIProviderId } from "@leadgrep/types";
import { pgTable, text, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, timestamptz, updatedAt } from "./_columns";
import { workspaces } from "./workspaces";

/**
 * A workspace's own AI key (at most one per workspace). `encrypted_api_key` holds AES-256-GCM
 * ciphertext produced by @leadgrep/security; plaintext keys are never stored.
 */
export const workspaceAISettings = pgTable("workspace_ai_settings", {
  id: id(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .unique("workspace_ai_settings_workspace_unique")
    .references(() => workspaces.id, { onDelete: "cascade" }),
  provider: text("provider").$type<AIProviderId>().notNull(),
  /** Null: the provider's default model. */
  model: text("model"),
  encryptedApiKey: text("encrypted_api_key").notNull(),
  /** When a test request last succeeded with this key (keys are verified before they are saved). */
  verifiedAt: timestamptz("verified_at").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});
