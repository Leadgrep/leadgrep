import { HIGH_INTENT_THRESHOLD, LEAD_TREND_DAYS } from "@leadgrep/types";
import { ArrowRight, Check, Flame, Inbox, type LucideIcon, Radar, Sun } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import {
  HorizontalBars,
  IntentLegend,
  ScoreColumns,
  TrendChart,
} from "@/components/dashboard/charts";
import { LocalTime } from "@/components/app/local-time";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { LEAD_STATUS_LABELS, RUN_STATUS_LABELS } from "@/lib/format";
import { providerName } from "@/server/providers";
import { requireWorkspace } from "@/server/session";

export const metadata: Metadata = { title: "Overview" };

const numberFormat = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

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
  const highIntentHref = `${base}/leads?minScore=${HIGH_INTENT_THRESHOLD}&sort=score`;

  const steps = [
    { done: projects.total > 0, label: "Describe your product", href: `${base}/projects/new` },
    { done: monitors.total > 0, label: "Create a monitor", href: `${base}/monitors/new` },
    { done: ai.active !== null, label: "Set up AI scoring", href: `${base}/settings` },
    { done: stats.totalLeads > 0, label: "Discover your first leads", href: `${base}/monitors` },
  ];
  const doneSteps = steps.filter((step) => step.done).length;
  const trendTotal = stats.leadsByDay.reduce((sum, day) => sum + day.count, 0);
  const highIntentShare =
    stats.totalLeads > 0 ? Math.round((stats.highIntentLeads / stats.totalLeads) * 100) : 0;

  return (
    <>
      <PageHeader
        title={workspace.name}
        description="Discovery at a glance."
        actions={
          <Button asChild className="h-9 px-3.5">
            <Link href={highIntentHref}>
              View high-intent leads <ArrowRight aria-hidden />
            </Link>
          </Button>
        }
      />

      {doneSteps < steps.length ? (
        <Card className="mb-6 bg-linear-to-br from-blue-50 to-violet-50/60 ring-blue-200/70 dark:from-blue-950/40 dark:to-violet-950/30">
          <CardHeader>
            <CardTitle className="text-lg font-semibold">Get started</CardTitle>
            <CardDescription>
              {doneSteps} of {steps.length} done. Finish these to start finding leads.
            </CardDescription>
            <CardAction>
              <span
                className="block h-2 w-32 overflow-hidden rounded-full bg-white ring-1 ring-blue-200"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={steps.length}
                aria-valuenow={doneSteps}
                aria-label="Setup progress"
              >
                <span
                  className="block h-full rounded-full bg-primary"
                  style={{ width: `${(doneSteps / steps.length) * 100}%` }}
                />
              </span>
            </CardAction>
          </CardHeader>
          <CardContent>
            <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {steps.map((step, index) => (
                <li key={step.label}>
                  {step.done ? (
                    <span className="flex items-center gap-2.5 rounded-xl bg-white/70 px-3 py-2.5 text-sm text-muted-foreground dark:bg-white/5">
                      <span className="grid size-6 place-items-center rounded-full bg-emerald-600 text-white">
                        <Check className="size-3.5" aria-label="Done" />
                      </span>
                      <span className="line-through">{step.label}</span>
                    </span>
                  ) : (
                    <Link
                      href={step.href}
                      className="flex items-center gap-2.5 rounded-xl bg-white px-3 py-2.5 text-sm font-medium shadow-xs ring-1 ring-blue-200 transition-colors hover:ring-primary dark:bg-card"
                    >
                      <span className="grid size-6 place-items-center rounded-full bg-blue-100 text-xs font-semibold text-blue-700">
                        {index + 1}
                      </span>
                      {step.label}
                      <ArrowRight className="ml-auto size-4 text-muted-foreground" aria-hidden />
                    </Link>
                  )}
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          icon={Inbox}
          tone="bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
          label="Total leads"
          value={stats.totalLeads}
          note={`${trendTotal} in the last ${LEAD_TREND_DAYS} days`}
          href={`${base}/leads`}
        />
        <StatTile
          icon={Flame}
          tone="bg-hot-soft text-hot-soft-foreground"
          label={`High intent (${HIGH_INTENT_THRESHOLD}+)`}
          value={stats.highIntentLeads}
          note={`${highIntentShare}% of all leads`}
          href={highIntentHref}
        />
        <StatTile
          icon={Sun}
          tone="bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
          label="New today (UTC)"
          value={stats.leadsToday}
          note="Since midnight UTC"
        />
        <StatTile
          icon={Radar}
          tone="bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-300"
          label="Active monitors"
          value={stats.activeMonitors}
          note={`${monitors.total} in total`}
          href={`${base}/monitors`}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="font-semibold">Leads discovered</CardTitle>
            <CardDescription>
              Per day, last {LEAD_TREND_DAYS} days (UTC). Hover a day for its numbers.
            </CardDescription>
            <CardAction>
              <IntentLegend threshold={HIGH_INTENT_THRESHOLD} />
            </CardAction>
          </CardHeader>
          <CardContent>
            <TrendChart days={stats.leadsByDay} threshold={HIGH_INTENT_THRESHOLD} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="font-semibold">By source</CardTitle>
            <CardDescription>All leads, by where they were found.</CardDescription>
          </CardHeader>
          <CardContent>
            <HorizontalBars
              emptyText="No leads yet."
              rows={stats.leadsByProvider.map(({ provider, count }) => ({
                key: provider,
                label: providerName(services, provider),
                count,
                href: `${base}/leads?providers=${provider}`,
              }))}
            />
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="font-semibold">Intent scores</CardTitle>
            <CardDescription>
              1 is irrelevant, 10 is ready to buy.
              {stats.unscoredLeads > 0 ? ` ${stats.unscoredLeads} not scored.` : ""}
            </CardDescription>
            <CardAction>
              <IntentLegend threshold={HIGH_INTENT_THRESHOLD} />
            </CardAction>
          </CardHeader>
          <CardContent>
            <ScoreColumns
              distribution={stats.scoreDistribution}
              threshold={HIGH_INTENT_THRESHOLD}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="font-semibold">Pipeline</CardTitle>
            <CardDescription>Leads by status.</CardDescription>
          </CardHeader>
          <CardContent>
            <HorizontalBars
              emptyText="No leads yet."
              rows={stats.leadsByStatus.map(({ status, count }) => ({
                key: status,
                label: LEAD_STATUS_LABELS[status],
                count,
                href: `${base}/leads?statuses=${status}`,
              }))}
            />
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="font-semibold">Recent runs</CardTitle>
          <CardDescription>The last runs across all monitors.</CardDescription>
          <CardAction>
            <Button asChild variant="outline" size="sm">
              <Link href={`${base}/monitors`}>All monitors</Link>
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          {stats.recentRuns.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No runs yet. Monitors run on their schedule, or click “Run now” on a monitor.
            </p>
          ) : (
            <div className="-mx-5 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-y bg-muted/50 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-5 py-2.5 font-medium">Monitor</th>
                    <th className="px-3 py-2.5 font-medium">Source</th>
                    <th className="px-3 py-2.5 font-medium">Status</th>
                    <th className="px-3 py-2.5 text-right font-medium">New leads</th>
                    <th className="px-5 py-2.5 text-right font-medium">Started</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {stats.recentRuns.map((run) => (
                    <tr key={run.id} className="transition-colors hover:bg-muted/40">
                      <td className="px-5 py-3 font-medium">
                        <Link
                          className="hover:text-primary hover:underline"
                          href={`${base}/monitors/${run.monitorId}`}
                        >
                          {run.monitorName}
                        </Link>
                      </td>
                      <td className="px-3 py-3 text-muted-foreground">
                        {providerName(services, run.provider)}
                      </td>
                      <td className="px-3 py-3">
                        <Badge
                          variant={run.status === "failed" ? "destructive" : "secondary"}
                          className={
                            run.status === "succeeded"
                              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                              : undefined
                          }
                        >
                          {RUN_STATUS_LABELS[run.status]}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        {run.leadsCreated > 0 ? (
                          <Link
                            className="font-semibold text-primary hover:underline"
                            href={`${base}/leads?runId=${run.id}`}
                          >
                            {run.leadsCreated}
                          </Link>
                        ) : (
                          <span className="text-muted-foreground">0</span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right text-muted-foreground">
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

function StatTile({
  icon: Icon,
  tone,
  label,
  value,
  note,
  href,
}: {
  icon: LucideIcon;
  tone: string;
  label: string;
  value: number;
  note: string;
  href?: string;
}) {
  const body = (
    <>
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        <span className={`grid size-9 place-items-center rounded-xl ${tone}`}>
          <Icon className="size-4.5" aria-hidden />
        </span>
      </div>
      <p className="mt-3 text-3xl font-bold tracking-tight" title={String(value)}>
        {value >= 10_000 ? numberFormat.format(value) : value.toLocaleString("en")}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{note}</p>
    </>
  );
  const className =
    "block rounded-xl bg-card p-5 shadow-[0_1px_2px_rgb(15_23_42/0.04),0_1px_3px_rgb(15_23_42/0.04)] ring-1 ring-foreground/8";
  return href ? (
    <Link
      href={href}
      className={`${className} transition-shadow duration-200 hover:shadow-md hover:ring-primary/30`}
    >
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}
