import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/app/page-header";
import { DeleteProjectButton } from "@/components/projects/delete-project-button";
import { ProjectForm } from "@/components/projects/project-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadOrNotFound, requireWorkspace } from "@/server/session";

export const metadata: Metadata = { title: "Project" };

export default async function ProjectPage({ params }: PageProps<"/w/[slug]/projects/[projectId]">) {
  const { slug, projectId } = await params;
  const { workspace, services, can } = await requireWorkspace(slug);
  const project = await loadOrNotFound(projectId, () =>
    services.projects.getProject(workspace.id, projectId),
  );
  const monitors = await services.monitors.listMonitors(
    workspace.id,
    { projectId },
    { page: 1, pageSize: 100 },
  );
  const canWrite = can("projects:write");

  return (
    <>
      <PageHeader
        title={project.name}
        actions={
          <Button variant="outline" asChild>
            <Link href={`/w/${slug}/leads?projectId=${project.id}`}>View leads</Link>
          </Button>
        }
      />
      <div className="grid gap-8 xl:grid-cols-[1fr_320px]">
        {canWrite ? (
          <ProjectForm workspaceId={workspace.id} slug={slug} project={project} />
        ) : (
          <p className="text-sm whitespace-pre-wrap">{project.productDescription}</p>
        )}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Monitors</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {monitors.items.length === 0 ? (
                <p className="text-muted-foreground">No monitors for this project yet.</p>
              ) : null}
              <ul className="space-y-2">
                {monitors.items.map((monitor) => (
                  <li key={monitor.id} className="flex items-center justify-between gap-2">
                    <Link
                      className="truncate hover:underline"
                      href={`/w/${slug}/monitors/${monitor.id}`}
                    >
                      {monitor.name}
                    </Link>
                    <Badge variant={monitor.isActive ? "secondary" : "outline"}>
                      {monitor.isActive ? "Active" : "Paused"}
                    </Badge>
                  </li>
                ))}
              </ul>
              {can("monitors:write") ? (
                <Button size="sm" variant="outline" asChild>
                  <Link href={`/w/${slug}/monitors/new?projectId=${project.id}`}>Add monitor</Link>
                </Button>
              ) : null}
            </CardContent>
          </Card>
          {canWrite ? (
            <DeleteProjectButton workspaceId={workspace.id} slug={slug} projectId={project.id} />
          ) : null}
        </div>
      </div>
    </>
  );
}
