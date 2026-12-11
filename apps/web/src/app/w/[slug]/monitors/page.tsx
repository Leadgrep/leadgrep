import type { Metadata } from "next";
import Link from "next/link";
import { LocalTime } from "@/components/app/local-time";
import { EmptyState, PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatInterval } from "@/lib/format";
import { requireWorkspace } from "@/server/session";

export const metadata: Metadata = { title: "Monitors" };

export default async function MonitorsPage({ params }: PageProps<"/w/[slug]/monitors">) {
  const { slug } = await params;
  const { workspace, services, can } = await requireWorkspace(slug);
  const [monitors, projects] = await Promise.all([
    services.monitors.listMonitors(workspace.id, {}, { page: 1, pageSize: 100 }),
    services.projects.listProjects(workspace.id, { page: 1, pageSize: 100 }),
  ]);
  const projectNames = new Map(projects.items.map((project) => [project.id, project.name]));

  return (
    <>
      <PageHeader
        title="Monitors"
        description="Monitors search sources for your keywords on a schedule."
        actions={
          can("monitors:write") && projects.total > 0 ? (
            <Button asChild>
              <Link href={`/w/${slug}/monitors/new`}>New monitor</Link>
            </Button>
          ) : null
        }
      />
      {monitors.items.length === 0 ? (
        <EmptyState title="No monitors yet">
          {projects.total === 0 ? (
            <>
              <Link className="underline" href={`/w/${slug}/projects/new`}>
                Create a project
              </Link>{" "}
              first, then add a monitor.
            </>
          ) : (
            "Create a monitor to start searching for posts."
          )}
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card shadow-xs">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">Monitor</th>
                <th className="px-4 py-2 font-medium">Project</th>
                <th className="px-4 py-2 font-medium">Sources</th>
                <th className="px-4 py-2 font-medium">Schedule</th>
                <th className="px-4 py-2 font-medium">Last run</th>
              </tr>
            </thead>
            <tbody>
              {monitors.items.map((monitor) => (
                <tr key={monitor.id} className="border-t">
                  <td className="px-4 py-3">
                    <Link
                      className="font-medium hover:underline"
                      href={`/w/${slug}/monitors/${monitor.id}`}
                    >
                      {monitor.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{projectNames.get(monitor.projectId) ?? "—"}</td>
                  <td className="px-4 py-3">{monitor.platforms.join(", ")}</td>
                  <td className="px-4 py-3">
                    {monitor.isActive ? (
                      formatInterval(monitor.pollingIntervalMinutes)
                    ) : (
                      <Badge variant="outline">Paused</Badge>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <LocalTime value={monitor.lastRunAt} mode="relative" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
