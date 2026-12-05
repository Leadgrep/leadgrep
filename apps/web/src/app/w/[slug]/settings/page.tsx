import type { Metadata } from "next";
import { PageHeader } from "@/components/app/page-header";
import { WorkspaceForm } from "@/components/settings/workspace-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireWorkspace } from "@/server/session";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage({ params }: PageProps<"/w/[slug]/settings">) {
  const { slug } = await params;
  const { workspace, services, can } = await requireWorkspace(slug);
  const ai = services.ai;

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
              AI intent scoring
              <Badge variant={ai.configured ? "secondary" : "destructive"}>
                {ai.configured ? "Enabled" : "Not configured"}
              </Badge>
            </CardTitle>
            <CardDescription>
              Scores every matching post from 1 to 10 and drops low-intent noise. Uses your own API
              key.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {ai.configured ? (
              <p>
                Provider: <strong>{ai.provider}</strong> · Model: <code>{ai.model}</code>
              </p>
            ) : (
              <>
                <p>{ai.reason}. Until it is set, matching posts are stored without a score.</p>
                <p className="text-muted-foreground">
                  AI keys are server settings: add <code>GEMINI_API_KEY</code> (or{" "}
                  <code>OPENAI_API_KEY</code> with <code>AI_PROVIDER=openai</code>) to the{" "}
                  <code>.env</code> file used by the web app and worker, then restart both. Keys are
                  never shown in the browser.
                </p>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
