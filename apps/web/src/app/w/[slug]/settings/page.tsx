import { AI_PROVIDER_NAMES, DEFAULT_AI_MODELS } from "@leadgrep/ai";
import type { Metadata } from "next";
import { LocalTime } from "@/components/app/local-time";
import { PageHeader } from "@/components/app/page-header";
import { AIKeyForm } from "@/components/settings/ai-key-form";
import { WorkspaceForm } from "@/components/settings/workspace-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireWorkspace } from "@/server/session";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage({ params }: PageProps<"/w/[slug]/settings">) {
  const { slug } = await params;
  const { workspace, services, can } = await requireWorkspace(slug);
  const ai = await services.workspaceAI.getSummary(workspace.id);

  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Workspace</CardTitle>
            <CardDescription>Your role: {workspace.role}</CardDescription>
          </CardHeader>
          <CardContent>
            {can("workspace:update") ? (
              <WorkspaceForm workspace={workspace} />
            ) : (
              <p className="text-sm text-muted-foreground">
                Only owners and admins can change workspace settings.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              AI
              <Badge variant={ai.active ? "secondary" : "destructive"}>
                {ai.active
                  ? ai.active.source === "workspace"
                    ? "Workspace key"
                    : "Server key"
                  : "Not set up"}
              </Badge>
            </CardTitle>
            <CardDescription>
              Scores every matching post from 1 to 10, drops low-intent noise and drafts replies.
              Uses your own Gemini or OpenAI key; usage is billed to that account.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            {ai.active ? (
              <p>
                {ai.active.source === "workspace" ? "This workspace's key" : "The server's key"}:{" "}
                <strong>{AI_PROVIDER_NAMES[ai.active.provider]}</strong> · Model:{" "}
                <code>{ai.active.model}</code>
                {ai.workspaceKey ? (
                  <span className="text-muted-foreground">
                    {" "}
                    · checked <LocalTime value={ai.workspaceKey.verifiedAt} mode="relative" />
                  </span>
                ) : null}
              </p>
            ) : (
              <p>
                No AI key yet. Until one is added, matching posts are stored without a score and
                replies cannot be drafted.
              </p>
            )}
            {can("providers:manage") ? (
              <>
                <p className="text-muted-foreground">
                  {ai.serverKey
                    ? "Add this workspace's own key to use a separate account; remove it to go back to the server's key."
                    : "The key is checked with one small request, stored encrypted and never shown again."}
                </p>
                <AIKeyForm
                  workspaceId={workspace.id}
                  saved={ai.workspaceKey}
                  defaultModels={DEFAULT_AI_MODELS}
                />
              </>
            ) : (
              <p className="text-muted-foreground">Only owners and admins can change the AI key.</p>
            )}
            <p className="text-xs text-muted-foreground">
              Server administrators can also set one key for every workspace with{" "}
              <code>GEMINI_API_KEY</code> or <code>OPENAI_API_KEY</code> in the server&apos;s{" "}
              <code>.env</code>.
            </p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
