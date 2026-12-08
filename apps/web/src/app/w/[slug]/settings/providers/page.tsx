import type { ProviderConfigField } from "@leadgrep/providers";
import type { Metadata } from "next";
import { LocalTime } from "@/components/app/local-time";
import { PageHeader } from "@/components/app/page-header";
import { ProviderCredentialsForm } from "@/components/settings/provider-credentials-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { listAccountSettings, listProviderSettings } from "@/server/providers";
import { requireWorkspace } from "@/server/session";

export const metadata: Metadata = { title: "Providers" };

/** " (Service: TwexAPI)": the non-secret choices behind a key, by their labels. */
function describeChoices(
  fields: ProviderConfigField[],
  configuration: Record<string, unknown> | null,
): string {
  const parts = fields.flatMap((field) => {
    const value = configuration?.[field.key];
    const label = field.options?.find((option) => option.value === value)?.label;
    return label ? [`${field.label}: ${label}`] : [];
  });
  return parts.length > 0 ? ` (${parts.join(", ")})` : "";
}

/**
 * Whether the server's key for a provider is its shared account's key (e.g. SOCIALCRAWL_API_TOKEN
 * for X), rather than a standalone service's.
 */
function serverUsesAccount(connection: {
  account: string | null;
  serverConfigured: boolean;
  serverConfiguration: Record<string, unknown> | null;
}): boolean {
  if (!connection.account || !connection.serverConfigured) return false;
  const service = connection.serverConfiguration?.service;
  return service === undefined || service === connection.account;
}

const STATUS_LABELS = {
  unvalidated: "Not tested",
  valid: "Working",
  invalid: "Rejected",
  error: "Check failed",
} as const;

export default async function ProvidersPage({ params }: PageProps<"/w/[slug]/settings/providers">) {
  const { slug } = await params;
  const { workspace, services, can } = await requireWorkspace(slug);
  const [providers, accounts] = await Promise.all([
    listProviderSettings(services, workspace.id),
    listAccountSettings(services, workspace.id),
  ]);
  const canManage = can("providers:manage");
  const accountNames = new Map(accounts.map((account) => [account.id, account.displayName]));

  return (
    <>
      <PageHeader
        title="Providers"
        description="Sources LeadGrep can search. Credentials are encrypted (AES-256-GCM) and never sent back to the browser."
      />
      <div className="space-y-6">
        {accounts.map((account) => (
          <Card key={account.id} className="border-primary/40">
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2">
                {account.displayName}
                <Badge variant="outline">one key for every paid source</Badge>
                {account.connection.connected ? (
                  <Badge
                    variant={account.connection.status === "valid" ? "secondary" : "destructive"}
                  >
                    {account.connection.status
                      ? STATUS_LABELS[account.connection.status]
                      : "Connected"}
                  </Badge>
                ) : account.connection.serverConfigured ? (
                  <Badge variant="secondary">Server key</Badge>
                ) : (
                  <Badge variant="outline">Not connected</Badge>
                )}
              </CardTitle>
              <CardDescription>{account.metadata.description}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <p>
                <span className="font-medium">Unlocks:</span> {account.providers.join(", ")}.
              </p>
              <ol className="list-decimal space-y-1 pl-5">
                {account.metadata.setupInstructions.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              {account.metadata.notes?.map((note) => (
                <p key={note} className="text-muted-foreground">
                  {note}
                </p>
              ))}
              {account.connection.serverConfigured && !account.connection.connected ? (
                <p>
                  This installation has a {account.displayName} key, so these sources work now. Add
                  this workspace&apos;s own key below to use a separate account instead.
                </p>
              ) : null}
              {account.connection.lastValidatedAt ? (
                <p className="text-xs text-muted-foreground">
                  Last tested{" "}
                  <LocalTime value={account.connection.lastValidatedAt} mode="relative" />
                </p>
              ) : null}
              {canManage ? (
                <ProviderCredentialsForm
                  workspaceId={workspace.id}
                  providerId={account.id}
                  connected={account.connection.connected}
                  credentialFields={account.metadata.credentialFields}
                  configFields={[]}
                  configuration={account.connection.configuration}
                />
              ) : (
                <p className="text-muted-foreground">
                  Only owners and admins can manage provider credentials.
                </p>
              )}
            </CardContent>
          </Card>
        ))}
        {providers.map((provider) => (
          <Card key={provider.id}>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2">
                {provider.displayName}
                <Badge variant="outline">{provider.metadata.availability}</Badge>
                {!provider.requiresCredentials ? (
                  <Badge variant="secondary">Ready, no key needed</Badge>
                ) : provider.connection.connected ? (
                  <Badge
                    variant={provider.connection.status === "valid" ? "secondary" : "destructive"}
                  >
                    {provider.connection.status
                      ? STATUS_LABELS[provider.connection.status]
                      : "Connected"}
                  </Badge>
                ) : provider.connection.account &&
                  (provider.connection.accountConnected ||
                    serverUsesAccount(provider.connection)) ? (
                  <Badge variant="secondary">
                    Uses your {accountNames.get(provider.connection.account) ?? "shared"} key
                  </Badge>
                ) : provider.connection.serverConfigured ? (
                  <Badge variant="secondary">Server key</Badge>
                ) : (
                  <Badge variant="outline">Not connected</Badge>
                )}
              </CardTitle>
              <CardDescription>{provider.metadata.description}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              {provider.metadata.setupInstructions.length > 0 ? (
                <ol className="list-decimal space-y-1 pl-5">
                  {provider.metadata.setupInstructions.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              ) : null}
              {provider.metadata.notes?.map((note) => (
                <p key={note} className="text-muted-foreground">
                  {note}
                </p>
              ))}
              {provider.requiresCredentials &&
              provider.connection.connected &&
              provider.connection.account ? (
                <p>
                  This workspace has its own key saved for {provider.displayName}
                  {describeChoices(
                    provider.metadata.configFields,
                    provider.connection.configuration,
                  )}
                  , used instead of your {accountNames.get(provider.connection.account) ?? "shared"}{" "}
                  key. Remove it below to go back.
                </p>
              ) : provider.requiresCredentials &&
                provider.connection.serverConfigured &&
                !provider.connection.connected &&
                !provider.connection.accountConnected &&
                !serverUsesAccount(provider.connection) ? (
                <p>
                  This installation has a key for {provider.displayName}
                  {describeChoices(
                    provider.metadata.configFields,
                    provider.connection.serverConfiguration,
                  )}
                  , so monitors can use it now.
                </p>
              ) : null}
              {provider.connection.lastValidatedAt ? (
                <p className="text-xs text-muted-foreground">
                  Last tested{" "}
                  <LocalTime value={provider.connection.lastValidatedAt} mode="relative" />
                </p>
              ) : null}
              {provider.requiresCredentials && canManage ? (
                provider.connection.account ? (
                  // Sources on a shared key: a key of their own is the exception, so it is tucked
                  // away, and open when this workspace has saved one.
                  <details
                    className="rounded-md border px-3 py-2"
                    open={provider.connection.connected}
                  >
                    <summary className="cursor-pointer font-medium">
                      {provider.metadata.standaloneSetup
                        ? "Use a standalone service instead"
                        : `Use a different ${accountNames.get(provider.connection.account) ?? ""} key`}
                    </summary>
                    <div className="mt-3 space-y-3">
                      {provider.metadata.standaloneSetup ? (
                        <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                          {provider.metadata.standaloneSetup.map((step) => (
                            <li key={step}>{step}</li>
                          ))}
                        </ul>
                      ) : null}
                      <ProviderCredentialsForm
                        workspaceId={workspace.id}
                        providerId={provider.id}
                        connected={provider.connection.connected}
                        credentialFields={provider.metadata.credentialFields}
                        configFields={provider.metadata.configFields}
                        configuration={provider.connection.configuration}
                      />
                    </div>
                  </details>
                ) : (
                  <ProviderCredentialsForm
                    workspaceId={workspace.id}
                    providerId={provider.id}
                    connected={provider.connection.connected}
                    credentialFields={provider.metadata.credentialFields}
                    configFields={provider.metadata.configFields}
                    configuration={provider.connection.configuration}
                  />
                )
              ) : null}
              {provider.requiresCredentials && !canManage ? (
                <p className="text-muted-foreground">
                  Only owners and admins can manage provider credentials.
                </p>
              ) : null}
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}
