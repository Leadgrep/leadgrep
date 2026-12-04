import type { JsonObject } from "@leadgrep/types";
import { index, jsonb, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, timestamptz, updatedAt } from "./_columns";
import { providerCredentialStatus } from "./enums";
import { workspaces } from "./workspaces";

/**
 * Per-workspace provider credentials. `encrypted_*` columns hold AES-256-GCM ciphertext
 * produced by @leadgrep/security — plaintext secrets are never stored.
 */
export const providerCredentials = pgTable(
  "provider_credentials",
  {
    id: id(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    encryptedApiKey: text("encrypted_api_key").notNull(),
    encryptedApiSecret: text("encrypted_api_secret"),
    /** Non-secret settings only (actor id, user agent…). */
    configuration: jsonb("configuration").$type<JsonObject>().notNull().default({}),
    status: providerCredentialStatus("status").notNull().default("unvalidated"),
    lastValidatedAt: timestamptz("last_validated_at"),
    lastValidationError: text("last_validation_error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("provider_credentials_workspace_provider_unique").on(t.workspaceId, t.provider),
    index("provider_credentials_provider_idx").on(t.provider),
  ],
);
