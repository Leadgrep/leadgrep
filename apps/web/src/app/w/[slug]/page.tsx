import { HIGH_INTENT_THRESHOLD } from "@leadgrep/types";
import { Check, Circle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { LocalTime } from "@/components/app/local-time";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LEAD_STATUS_LABELS, RUN_STATUS_LABELS } from "@/lib/format";
import { providerName } from "@/server/providers";
import { requireWorkspace } from "@/server/session";

export const metadata: Metadata = { title: "Overview" };

export default async function OverviewPage({ params }: PageProps<"/w/[slug]">) {
  const { slug } = await params;
  const { workspace, services } = await requireWorkspace(slug);
  const [stats, projects, monitors, ai] = await Promise.all([
    services.statistics.getDiscoveryStatistics(workspace.id),
    services.projects.listProjects(workspace.id, { page: 1, pageSize: 1 }),
    services.monitors.listMonitors(workspace.id, {}, { page: 1, pageSize: 1 }),
    services.workspaceAI.getSummary(workspace.id),
  ]);
  const base = `/w/${slug}`;
  const maxScoreCount = Math.max(1, ...stats.scoreDistribution.map((entry) => entry.count));

  const steps = [
    { done: projects.total > 0, label: "Describe your product", href: `${base}/projects/new` },
    { done: monitors.total > 0, label: "Create a monitor", href: `${base}/monitors/new` },
    { done: ai.active !== null, label: "Set up AI scoring", href: `${base}/settings` },
    { done: stats.totalLeads > 0, label: "Discover your first leads", href: `${base}/monitors` },
  ];

  return (
    <>
      <PageHeader
        title={workspace.name}
        description="Discovery at a glance."
        actions={
          <Button asChild>
            <Link href={`${base}/leads?minScore=${HIGH_INTENT_THRESHOLD}&sort=score`}>
              View high-intent leads
            </Link>
          </Button>
        }
      />

      {steps.some((step) => !step.done) ? (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Get started</CardTitle>
            <CardDescription>Finish these steps to start finding leads.</CardDescription>
          </CardHeader>
          <CardContent>
            <ol className="space-y-2">
              {steps.map((step) => (
                <li key={step.label} className="flex items-center gap-2 text-sm">
                  {step.done ? (
                    <Check className="size-4 text-emerald-600" aria-label="Done" />
                  ) : (
                    <Circle className="size-4 text-muted-foreground" aria-label="To do" />
                  )}
                  {step.done ? (
                    <span className="text-muted-foreground line-through">{step.label}</span>
                  ) : (
                    <Link
                      href={step.href}
                      className="font-medium underline-offset-4 hover:underline"
                    >
                      {step.label}
                    </Link>
                  )}
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Total leads" value={stats.totalLeads} />
        <Stat label={`High intent (${HIGH_INTENT_THRESHOLD}+)`} value={stats.highIntentLeads} />
        <Stat label="New today (UTC)" value={stats.leadsToday} />
        <Stat label="Active monitors" value={stats.activeMonitors} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Intent scores</CardTitle>
            <CardDescription>
              {stats.unscoredLeads > 0 ? `${stats.unscoredLeads} lead(s) not scored. ` : ""}
              Scores run from 1 (irrelevant) to 10 (ready to buy).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-1.5" aria-label="Leads per intent score">
              {stats.scoreDistribution
                .slice()
                .reverse()
                .map(({ score, count }) => (
                  <li key={score} className="flex items-center gap-3 text-sm">
                    <span className="w-6 text-right tabular-nums text-muted-foreground">
                      {score}
                    </span>
                    <span className="h-2 flex-1 rounded-full bg-muted">
                      <span
                        className={`block h-2 rounded-full ${score >= HIGH_INTENT_THRESHOLD ? "bg-emerald-600" : "bg-foreground/30"}`}
                        style={{ width: `${(count / maxScoreCount) * 100}%` }}
                      />
                    </span>
                    <span className="w-10 tabular-nums">{count}</span>
                  </li>
                ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Pipeline</CardTitle>
            <CardDescription>Leads by status.</CardDescription>
          </CardHeader>
          <CardContent>
            {stats.leadsByStatus.length === 0 ? (
              <p className="text-sm text-muted-foreground">No leads yet.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {stats.leadsByStatus.map(({ status, count }) => (
                  <li key={status} className="flex justify-between">
                    <Link className="hover:underline" href={`${base}/leads?statuses=${status}`}>
                      {LEAD_STATUS_LABELS[status]}
                    </Link>
                    <span className="tabular-nums">{count}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Recent runs</CardTitle>
        </CardHeader>
        <CardContent>
          {stats.recentRuns.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No runs yet. Monitors run on their schedule, or click “Run now” on a monitor.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-muted-foreground">
                  <tr>
                    <th className="pb-2 font-medium">Monitor</th>
                    <th className="pb-2 font-medium">Provider</th>
                    <th className="pb-2 font-medium">Status</th>
                    <th className="pb-2 font-medium">Leads</th>
                    <th className="pb-2 font-medium">Started</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.recentRuns.map((run) => (
                    <tr key={run.id} className="border-t">
                      <td className="py-2">
                        <Link
                          className="hover:underline"
                          href={`${base}/monitors/${run.monitorId}`}
                        >
                          {run.monitorName}
                        </Link>
                      </td>
                      <td className="py-2">{providerName(services, run.provider)}</td>
                      <td className="py-2">
                        <Badge variant={run.status === "failed" ? "destructive" : "secondary"}>
                          {RUN_STATUS_LABELS[run.status]}
                        </Badge>
                      </td>
                      <td className="py-2 tabular-nums">{run.leadsCreated}</td>
                      <td className="py-2">
                        <LocalTime value={run.startedAt} mode="relative" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <Card>
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-3xl tabular-nums">{value}</CardTitle>
      </CardHeader>
    </Card>
  );
}
