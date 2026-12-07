import type {
  Id,
  ProviderConnectionSummary,
  ProviderCredentialRecord,
  ProviderCredentials,
  ProviderId,
} from "@leadgrep/types";
import { connectProviderSchema, type ConnectProviderInput } from "@leadgrep/validation";
import { BusinessValidationError, NotFoundError } from "../errors";
import type { Repositories } from "../interfaces/repositories";
import {
  systemClock,
  type Clock,
  type CredentialResolver,
  type ProviderLookup,
  type SecretCipher,
} from "../interfaces/services";

/** AAD binding a ciphertext to its workspace, provider and field (matches @leadgrep/security). */
export function credentialAad(
  workspaceId: Id,
  provider: ProviderId,
  field: "apiKey" | "apiSecret",
): string {
  return `leadgrep:provider-credential:${workspaceId}:${provider}:${field}`;
}

function toSummary(
  provider: ProviderId,
  record: ProviderCredentialRecord | undefined,
  server: ProviderCredentials | undefined,
): ProviderConnectionSummary {
  return {
    provider,
    connected: Boolean(record),
    serverConfigured: Boolean(server?.apiKey),
    serverConfiguration: server?.apiKey ? (server.configuration ?? {}) : null,
    status: record?.status ?? null,
    lastValidatedAt: record?.lastValidatedAt ?? null,
    configuration: record?.configuration ?? {},
  };
}

function decryptRecord(
  cipher: SecretCipher,
  record: ProviderCredentialRecord,
): ProviderCredentials {
  return {
    apiKey: cipher.decrypt(
      record.encryptedApiKey,
      credentialAad(record.workspaceId, record.provider, "apiKey"),
    ),
    apiSecret: record.encryptedApiSecret
      ? cipher.decrypt(
          record.encryptedApiSecret,
          credentialAad(record.workspaceId, record.provider, "apiSecret"),
        )
      : undefined,
    configuration: record.configuration,
  };
}

/** Only provider-originated messages are shown to users; anything else gets a generic message. */
function safeValidationMessage(error: unknown): string {
  if (error instanceof Error && error.name === "ProviderError") return error.message;
  return "Could not validate the credentials. Check the worker/web logs for details.";
}

export interface ProviderCredentialServiceDependencies {
  repositories: Pick<Repositories, "providerCredentials">;
  providers: ProviderLookup;
  cipher: SecretCipher;
  clock?: Clock;
  /** Whether the installation has its own credentials for a provider (e.g. from the environment). */
  serverCredentials?: (providerId: ProviderId) => ProviderCredentials | undefined;
}

/**
 * Manages workspace provider credentials. Secrets are encrypted before storage and never
 * returned: every read returns a `ProviderConnectionSummary`.
 */
export function createProviderCredentialService(deps: ProviderCredentialServiceDependencies) {
  const { providerCredentials } = deps.repositories;
  const clock = deps.clock ?? systemClock;
  const server = (providerId: ProviderId) => deps.serverCredentials?.(providerId);

  function requireProvider(providerId: ProviderId) {
    const provider = deps.providers.find(providerId);
    if (!provider) throw new NotFoundError("Provider");
    return provider;
  }

  return {
    /** Every registered provider with its connection state for the workspace. */
    async listConnections(workspaceId: Id): Promise<ProviderConnectionSummary[]> {
      const records = new Map(
        (await providerCredentials.listForWorkspace(workspaceId)).map((record) => [
          record.provider,
          record,
        ]),
      );
      return deps.providers
        .list()
        .map((provider) => toSummary(provider.id, records.get(provider.id), server(provider.id)));
    },

    async connect(
      workspaceId: Id,
      providerId: ProviderId,
      input: ConnectProviderInput,
    ): Promise<ProviderConnectionSummary> {
      const provider = requireProvider(providerId);
      if (!provider.requiresCredentials) {
        throw new BusinessValidationError(`${provider.displayName} does not use credentials`);
      }
      const data = connectProviderSchema.parse(input);
      const record = await providerCredentials.upsert({
        workspaceId,
        provider: provider.id,
        encryptedApiKey: deps.cipher.encrypt(
          data.apiKey,
          credentialAad(workspaceId, provider.id, "apiKey"),
        ),
        encryptedApiSecret: data.apiSecret
          ? deps.cipher.encrypt(
              data.apiSecret,
              credentialAad(workspaceId, provider.id, "apiSecret"),
            )
          : null,
        configuration: data.configuration,
      });
      return toSummary(provider.id, record, server(provider.id));
    },

    /** Calls the provider to check the stored credentials and records the outcome. */
    async validate(
      workspaceId: Id,
      providerId: ProviderId,
    ): Promise<{ valid: boolean; message?: string }> {
      const provider = requireProvider(providerId);
      const record = await providerCredentials.find(workspaceId, provider.id);
      if (!record) throw new NotFoundError("Provider credentials");

      let result: { valid: boolean; message?: string };
      let status: "valid" | "invalid" | "error";
      try {
        result = await provider.validateCredentials(decryptRecord(deps.cipher, record));
        status = result.valid ? "valid" : "invalid";
      } catch (error) {
        result = { valid: false, message: safeValidationMessage(error) };
        status = "error";
      }

      await providerCredentials.updateValidation(workspaceId, provider.id, {
        status,
        error: result.valid ? null : (result.message ?? "Invalid credentials"),
        validatedAt: clock.now(),
      });
      return result;
    },

    async disconnect(workspaceId: Id, providerId: ProviderId): Promise<void> {
      if (!(await providerCredentials.delete(workspaceId, providerId))) {
        throw new NotFoundError("Provider credentials");
      }
    },
  };
}

export type ProviderCredentialService = ReturnType<typeof createProviderCredentialService>;

/**
 * Server-side credential resolution: the workspace's stored (encrypted) credentials first, then an
 * optional deployment-wide fallback (e.g. keys from environment variables on a self-hosted install).
 */
export function createCredentialResolver(deps: {
  repositories: Pick<Repositories, "providerCredentials">;
  cipher: SecretCipher;
  fallback?: (providerId: ProviderId) => ProviderCredentials | undefined;
}): CredentialResolver {
  return {
    async resolve(workspaceId, providerId) {
      const record = await deps.repositories.providerCredentials.find(workspaceId, providerId);
      if (record) return decryptRecord(deps.cipher, record);
      return deps.fallback?.(providerId);
    },
  };
}
