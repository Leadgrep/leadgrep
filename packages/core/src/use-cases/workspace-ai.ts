import type { Id, WorkspaceAISettingsRecord, WorkspaceAISummary } from "@leadgrep/types";
import { saveWorkspaceAISchema, type SaveWorkspaceAIInput } from "@leadgrep/validation";
import { BusinessValidationError, InvalidStateError, NotFoundError } from "../errors";
import type { Repositories } from "../interfaces/repositories";
import {
  noopLogger,
  systemClock,
  type AIResolver,
  type AIServiceFactory,
  type AIServices,
  type Clock,
  type Logger,
  type SecretCipher,
} from "../interfaces/services";

/** AAD binding an encrypted AI key to its workspace (matches @leadgrep/security's AES-GCM). */
export function workspaceAIKeyAad(workspaceId: Id): string {
  return `leadgrep:workspace-ai-key:${workspaceId}`;
}

/** Shown when a stored key cannot be decrypted, e.g. after ENCRYPTION_KEY was changed. */
export const UNREADABLE_AI_KEY_MESSAGE =
  "This workspace's AI key can no longer be decrypted (the server's ENCRYPTION_KEY may have changed). An admin needs to enter it again in Settings.";

/** Only messages from LeadGrep's AI adapters are shown; they never contain keys or prompts. */
function verificationMessage(error: unknown): string {
  if (error instanceof Error && error.name === "AIError") return error.message;
  return "Could not verify the API key. Please try again.";
}

/** Providers answer an unknown model with HTTP 404; everything else is about the key. */
function verificationField(error: unknown): "apiKey" | "model" {
  return (error as { status?: unknown } | null)?.status === 404 ? "model" : "apiKey";
}

export interface WorkspaceAIDependencies {
  repositories: Pick<Repositories, "workspaceAISettings">;
  cipher: SecretCipher;
  factory: AIServiceFactory;
  /** The deployment-wide key from the environment, used when a workspace has none. */
  server?: AIServices;
  clock?: Clock;
  logger?: Logger;
}

/**
 * Bring-your-own AI key per workspace. Keys are verified with a minimal request, encrypted before
 * storage and never returned. Scoring and reply drafting use the workspace's key when it has one,
 * otherwise the server's.
 */
export function createWorkspaceAIService(deps: WorkspaceAIDependencies) {
  const { workspaceAISettings } = deps.repositories;
  const clock = deps.clock ?? systemClock;
  const logger = deps.logger ?? noopLogger;

  function summarize(record: WorkspaceAISettingsRecord | null): WorkspaceAISummary {
    const serverKey = deps.server
      ? { provider: deps.server.provider, model: deps.server.model }
      : null;
    if (!record) {
      return {
        active: serverKey ? { source: "server", ...serverKey } : null,
        workspaceKey: null,
        serverKey,
      };
    }
    const model = record.model ?? deps.factory.defaultModel(record.provider);
    return {
      active: { source: "workspace", provider: record.provider, model },
      workspaceKey: {
        provider: record.provider,
        model: record.model,
        verifiedAt: record.verifiedAt,
        updatedAt: record.updatedAt,
      },
      serverKey,
    };
  }

  const resolver: AIResolver = {
    async resolve(workspaceId) {
      const record = await workspaceAISettings.find(workspaceId);
      if (!record) return deps.server;
      let apiKey: string;
      try {
        apiKey = deps.cipher.decrypt(record.encryptedApiKey, workspaceAIKeyAad(workspaceId));
      } catch (error) {
        logger.error({ workspaceId, err: error }, "Could not decrypt the workspace AI key");
        throw new InvalidStateError(UNREADABLE_AI_KEY_MESSAGE);
      }
      return {
        ...deps.factory.create({ provider: record.provider, apiKey, model: record.model }),
        source: "workspace",
      };
    },
  };

  return {
    resolver,

    async getSummary(workspaceId: Id): Promise<WorkspaceAISummary> {
      return summarize(await workspaceAISettings.find(workspaceId));
    },

    /**
     * Verifies the key with a minimal request to the provider, then stores it encrypted (replacing
     * the workspace's previous key). A key that fails verification is not stored.
     */
    async saveKey(workspaceId: Id, input: SaveWorkspaceAIInput): Promise<WorkspaceAISummary> {
      const settings = saveWorkspaceAISchema.parse(input);
      try {
        await deps.factory.verify(settings);
      } catch (error) {
        logger.warn(
          { workspaceId, provider: settings.provider, err: verificationMessage(error) },
          "Workspace AI key verification failed",
        );
        throw new BusinessValidationError(verificationMessage(error), verificationField(error));
      }
      const record = await workspaceAISettings.upsert({
        workspaceId,
        provider: settings.provider,
        model: settings.model,
        encryptedApiKey: deps.cipher.encrypt(settings.apiKey, workspaceAIKeyAad(workspaceId)),
        verifiedAt: clock.now(),
      });
      logger.info({ workspaceId, provider: settings.provider }, "Workspace AI key saved");
      return summarize(record);
    },

    /** Removes the workspace's key; the server's key (if any) applies again. */
    async removeKey(workspaceId: Id): Promise<WorkspaceAISummary> {
      if (!(await workspaceAISettings.delete(workspaceId))) {
        throw new NotFoundError("Workspace AI key");
      }
      return summarize(null);
    },
  };
}

export type WorkspaceAIService = ReturnType<typeof createWorkspaceAIService>;
