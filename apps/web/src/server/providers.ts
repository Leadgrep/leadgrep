import type { ProviderConnectionSummary } from "@leadgrep/types";
import type { LeadGrepCredentialAccount, ProviderMetadata } from "@leadgrep/providers";
import { isSourceId, SOURCE_BRANDS } from "@/lib/sources";
import type { ServerContainer } from "./container";

/** Browser-safe provider description: metadata plus connection state, never secrets. */
export interface ProviderSettings {
  id: string;
  displayName: string;
  requiresCredentials: boolean;
  metadata: ProviderMetadata;
  connection: ProviderConnectionSummary;
}

export async function listProviderSettings(
  container: ServerContainer,
  workspaceId: string,
): Promise<ProviderSettings[]> {
  const connections = new Map(
    (await container.credentials.listConnections(workspaceId)).map((c) => [c.provider, c]),
  );
  return container.providers.list().map((provider) => ({
    id: provider.id,
    displayName: provider.displayName,
    requiresCredentials: provider.requiresCredentials,
    metadata: provider.metadata,
    connection: connections.get(provider.id) ?? {
      provider: provider.id,
      connected: false,
      account: provider.credentialAccount ?? null,
      accountConnected: false,
      serverConfigured: false,
      serverConfiguration: null,
      status: null,
      lastValidatedAt: null,
      configuration: {},
    },
  }));
}

/** A shared account (one key for several providers, e.g. SocialCrawl), browser-safe. */
export interface AccountSettings {
  id: string;
  displayName: string;
  metadata: LeadGrepCredentialAccount["metadata"];
  connection: ProviderConnectionSummary;
  /** Display names of the providers this key serves. */
  providers: string[];
}

export async function listAccountSettings(
  container: ServerContainer,
  workspaceId: string,
): Promise<AccountSettings[]> {
  const connections = new Map(
    (await container.credentials.listAccounts(workspaceId)).map((c) => [c.provider, c]),
  );
  return container.providers.listAccounts().map((account) => ({
    id: account.id,
    displayName: account.displayName,
    metadata: account.metadata,
    connection: connections.get(account.id)!,
    providers: container.providers
      .list()
      .filter((provider) => provider.credentialAccount === account.id)
      .map((provider) => provider.displayName),
  }));
}

/** Whether a provider can search now: no key needed, its own key, a shared key or a server key. */
export function providerReady(provider: ProviderSettings): boolean {
  return (
    !provider.requiresCredentials ||
    provider.connection.connected ||
    provider.connection.accountConnected ||
    provider.connection.serverConfigured
  );
}

/** Projects and selectable sources for the monitor form. */
export async function getMonitorFormOptions(container: ServerContainer, workspaceId: string) {
  const [projects, providers] = await Promise.all([
    container.projects.listProjects(workspaceId, { page: 1, pageSize: 100 }),
    listProviderSettings(container, workspaceId),
  ]);
  return {
    projects: projects.items.map(({ id, name, keywords }) => ({ id, name, keywords })),
    providers: providers.map((provider) => {
      const ready = providerReady(provider);
      const note =
        provider.id === "mock"
          ? "Development only: generates fake posts labelled [MOCK DATA]."
          : ready
            ? undefined
            : provider.connection.account
              ? "Add your SocialCrawl key under Providers first."
              : "Add credentials under Providers first.";
      return { id: provider.id, displayName: provider.displayName, ready, note };
    }),
  };
}

/** A provider's display name ("X (Twitter)"), or its id when it is no longer installed. */
export function providerName(container: ServerContainer, providerId: string): string {
  return container.providers.find(providerId)?.displayName ?? providerId;
}

/**
 * A lead's source as shown next to its tile: the short source name ("X", "Reddit"), plus the
 * website for items found on one. Leaves out the service it was searched through.
 */
export function leadSourceName(
  container: ServerContainer,
  lead: { provider: string; metadata: Record<string, unknown> },
): string {
  const name = isSourceId(lead.provider)
    ? SOURCE_BRANDS[lead.provider].name
    : providerName(container, lead.provider);
  const domain = lead.metadata.domain;
  return typeof domain === "string" && domain ? `${name} (${domain})` : name;
}

/**
 * Where a lead came from: "X (Twitter) via TwexAPI" when the provider recorded the service it
 * searched through (`metadata.via`), else the provider's name.
 */
export function leadSource(
  container: ServerContainer,
  lead: { provider: string; metadata: Record<string, unknown> },
): string {
  const provider = providerName(container, lead.provider);
  // Items found on a website name it: "Source (example.com) via Service".
  const domain = lead.metadata.domain;
  const name = typeof domain === "string" && domain ? `${provider} (${domain})` : provider;
  const via = lead.metadata.via;
  return typeof via === "string" && via ? `${name} via ${via}` : name;
}
