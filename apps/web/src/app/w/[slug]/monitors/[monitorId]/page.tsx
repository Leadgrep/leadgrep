import type { Metadata } from "next";
import Link from "next/link";
import { AutoRefresh } from "@/components/app/auto-refresh";
import { LocalTime } from "@/components/app/local-time";
import { PageHeader } from "@/components/app/page-header";
import { MonitorActions } from "@/components/monitors/monitor-actions";
import { MonitorForm } from "@/components/monitors/monitor-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatInterval, RUN_STATUS_LABELS } from "@/lib/format";
import { getMonitorFormOptions, providerName } from "@/server/providers";
import { loadOrNotFound, requireWorkspace } from "@/server/session";

export const metadata: Metadata = { title: "Monitor" };

export default async function MonitorPage({
  params,
  searchParams,
}: PageProps<"/w/[slug]/monitors/[monitorId]">) {
  const [{ slug, monitorId }, query] = await Promise.all([params, searchParams]);
  const { workspace, services, can } = await requireWorkspace(slug);
  const monitor = await loadOrNotFound(monitorId, () =>
    services.monitors.getMonitor(workspace.id, monitorId),
  );
  const [runs, options] = await Promise.all([
    services.monitors.listMonitorRuns(workspace.id, { monitorId }, { page: 1, pageSize: 20 }),
    getMonitorFormOptions(services, workspace.id),
  ]);
  const inProgress = runs.items.some((run) => run.status === "queued" || run.status === "running");
  const project = options.projects.find((candidate) => candidate.id === monitor.projectId);

  return (
    <>
      <AutoRefresh active={inProgress} />
      <PageHeader
        title={monitor.name}
        description={
          <>
            {project ? (
              <Link className="hover:underline" href={`/w/${slug}/projects/${project.id}`}>
                {project.name}
              </Link>
            ) : null}
            {" · "}
            {monitor.isActive ? (
              <>
                {formatInterval(monitor.pollingIntervalMinutes)} · next run{" "}
                <LocalTime value={monitor.nextRunAt} mode="relative" />
              </>
            ) : (
              "Paused: runs only when you click “Run now”"
            )}
          </>
        }
        actions={
          <MonitorActions
            workspaceId={workspace.id}
            slug={slug}
            monitorId={monitor.id}
            isActive={monitor.isActive}
            canWrite={can("monitors:write")}
            canRun={can("monitors:run")}
          />
        }
      />

      {query.onboarding === "1" ? (
        <Card className="mb-6 border-emerald-600/40 bg-emerald-50/50 dark:bg-emerald-950/20">
          <CardHeader>
            <CardTitle>You&apos;re set up</CardTitle>
            <CardDescription>
              Click “Run now” to search immediately. The first run looks back 72 hours; new leads
              appear in the{" "}
              <Link className="underline" href={`/w/${slug}/leads`}>
                lead inbox
              </Link>
              .
            </CardDescription>
          </CardHeader>
        </Card>
      ) : null}

      <Card className="mb-8">
        <CardHeader>
          <CardTitle>Run history</CardTitle>
          <CardDescription>
            One run per source each time the monitor runs. Click a lead count to see those leads, or{" "}
            <Link className="underline" href={`/w/${slug}/leads?monitorId=${monitor.id}`}>
              view every lead from this monitor
            </Link>
            .
          </CardDescription>
        </CardHeader>
        <CardContent>
          {runs.items.length === 0 ? (
            <p className="text-sm text-muted-foreground">No runs yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-muted-foreground">
                  <tr>
                    <th className="pb-2 font-medium">Started</th>
                    <th className="pb-2 font-medium">Source</th>
                    <th className="pb-2 font-medium">Status</th>
                    <th className="pb-2 font-medium">Fetched</th>
                    <th className="pb-2 font-medium">New leads</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.items.map((run) => (
                    <tr key={run.id} className="border-t align-top">
                      <td className="py-2">
                        <LocalTime value={run.startedAt} />
                      </td>
                      <td className="py-2">{providerName(services, run.provider)}</td>
                      <td className="py-2">
                        <Badge variant={run.status === "failed" ? "destructive" : "secondary"}>
                          {RUN_STATUS_LABELS[run.status]}
                        </Badge>
                        {run.errorMessage ? (
                          <p className="mt-1 max-w-md text-xs text-destructive">
                            {run.errorMessage}
                          </p>
                        ) : null}
                      </td>
                      <td className="py-2 tabular-nums">{run.postsFetched}</td>
                      <td className="py-2 tabular-nums">
                        {run.leadsCreated > 0 ? (
                          <Link
                            className="font-medium underline underline-offset-4"
                            href={`/w/${slug}/leads?runId=${run.id}`}
                          >
                            {run.leadsCreated}
                          </Link>
                        ) : (
                          run.leadsCreated
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {can("monitors:write") ? (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">Settings</h2>
          <MonitorForm workspaceId={workspace.id} slug={slug} monitor={monitor} options={options} />
        </section>
      ) : null}
    </>
  );
}
