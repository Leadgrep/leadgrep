import { LEAD_SORT_FIELDS, LEAD_STATUSES, type Lead, type MonitorRun } from "@leadgrep/types";
import { MessageSquareText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { selectClassName } from "@/components/app/field";
import { LocalTime } from "@/components/app/local-time";
import { EmptyState, PageHeader } from "@/components/app/page-header";
import { Pagination } from "@/components/app/pagination";
import { ScoreBadge } from "@/components/app/score-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { INTENT_CATEGORY_LABELS, LEAD_STATUS_LABELS } from "@/lib/format";
import { leadSource, providerName } from "@/server/providers";
import { requireWorkspace } from "@/server/session";

export const metadata: Metadata = { title: "Lead inbox" };

const SORT_LABELS: Record<(typeof LEAD_SORT_FIELDS)[number], string> = {
  newest: "Newest discovered",
  score: "Highest intent",
  published: "Newest posts",
};

function first(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

export default async function LeadsPage({ params, searchParams }: PageProps<"/w/[slug]/leads">) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const { workspace, services } = await requireWorkspace(slug);

  let result;
  let invalidFilters = false;
  try {
    result = await services.leads.getLeadInbox(workspace.id, query);
  } catch {
    // Hand-edited URLs with invalid filters: show everything instead of an error page.
    invalidFilters = true;
    result = await services.leads.getLeadInbox(workspace.id, {});
  }
  const runId = invalidFilters ? "" : first(query.runId);
  const [projects, monitors, run] = await Promise.all([
    services.projects.listProjects(workspace.id, { page: 1, pageSize: 100 }),
    services.monitors.listMonitors(workspace.id, {}, { page: 1, pageSize: 100 }),
    runId
      ? services.monitors.getMonitorRun(workspace.id, runId).catch((): MonitorRun | null => null)
      : null,
  ]);
  const monitorNames = new Map(monitors.items.map((monitor) => [monitor.id, monitor.name]));
  const base = `/w/${slug}/leads`;
  const hasFilters = Object.keys(query).some((key) => key !== "page" && key !== "sort");

  return (
    <>
      <PageHeader
        title="Lead inbox"
        description="Posts where people describe problems your product solves."
      />

      <form
        method="get"
        action={base}
        className="mb-6 grid gap-3 rounded-xl border bg-card p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7"
      >
        {runId ? <input type="hidden" name="runId" value={runId} /> : null}
        <label className="space-y-1 lg:col-span-2">
          <span className="text-xs font-medium text-muted-foreground">Search</span>
          <Input
            name="search"
            defaultValue={first(query.search)}
            placeholder="Words in the post or author"
          />
        </label>
        <label className="space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Min. score</span>
          <select name="minScore" defaultValue={first(query.minScore)} className={selectClassName}>
            <option value="">Any</option>
            {[9, 7, 5, 3].map((score) => (
              <option key={score} value={score}>
                {score}+
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Status</span>
          <select name="statuses" defaultValue={first(query.statuses)} className={selectClassName}>
            <option value="">Any</option>
            {LEAD_STATUSES.map((status) => (
              <option key={status} value={status}>
                {LEAD_STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Project</span>
          <select
            name="projectId"
            defaultValue={first(query.projectId)}
            className={selectClassName}
          >
            <option value="">All projects</option>
            {projects.items.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Monitor</span>
          <select
            name="monitorId"
            defaultValue={first(query.monitorId)}
            className={selectClassName}
          >
            <option value="">All monitors</option>
            {monitors.items.map((monitor) => (
              <option key={monitor.id} value={monitor.id}>
                {monitor.name}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Sort</span>
          <select
            name="sort"
            defaultValue={first(query.sort) || "newest"}
            className={selectClassName}
          >
            {LEAD_SORT_FIELDS.map((sort) => (
              <option key={sort} value={sort}>
                {SORT_LABELS[sort]}
              </option>
            ))}
          </select>
        </label>
        <div className="flex gap-2 sm:col-span-2 lg:col-span-4 xl:col-span-7">
          <Button type="submit" size="sm">
            Apply filters
          </Button>
          {hasFilters ? (
            <Button variant="ghost" size="sm" asChild>
              <Link href={base}>Clear</Link>
            </Button>
          ) : null}
        </div>
      </form>

      {runId ? (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm dark:border-blue-900 dark:bg-blue-950/40">
          <p>
            {run ? (
              <>
                Showing leads from the {providerName(services, run.provider)} run of{" "}
                <Link
                  className="font-medium underline"
                  href={`/w/${slug}/monitors/${run.monitorId}`}
                >
                  {monitorNames.get(run.monitorId) ?? "a monitor"}
                </Link>{" "}
                on <LocalTime value={run.startedAt} />.
              </>
            ) : (
              "Showing leads from one monitor run."
            )}
          </p>
          <div className="flex gap-2">
            {run ? (
              <Button variant="outline" size="sm" asChild>
                <Link href={`${base}?monitorId=${run.monitorId}`}>All runs of this monitor</Link>
              </Button>
            ) : null}
            <Button variant="ghost" size="sm" asChild>
              <Link href={base}>Show all leads</Link>
            </Button>
          </div>
        </div>
      ) : null}

      {invalidFilters ? (
        <p className="mb-4 text-sm text-destructive">
          Some filters in the address were invalid and were ignored.
        </p>
      ) : null}

      {result.items.length === 0 ? (
        <EmptyState title={hasFilters ? "No leads match these filters" : "No leads yet"}>
          {runId && run && run.leadsCreated > 0 ? (
            "The leads this run found have since been deleted, or don't match the other filters."
          ) : hasFilters ? (
            "Try a lower minimum score or clear the filters."
          ) : (
            <>
              Leads appear here after a monitor runs.{" "}
              <Link className="underline" href={`/w/${slug}/monitors`}>
                Check your monitors
              </Link>
              .
            </>
          )}
        </EmptyState>
      ) : (
        <ul className="space-y-3">
          {result.items.map((lead) => (
            <LeadRow
              key={lead.id}
              lead={lead}
              href={`${base}/${lead.id}`}
              source={leadSource(services, lead)}
              monitorName={lead.monitorId ? monitorNames.get(lead.monitorId) : undefined}
            />
          ))}
        </ul>
      )}

      <Pagination
        basePath={base}
        query={query}
        page={result.page}
        totalPages={result.totalPages}
        total={result.total}
      />
    </>
  );
}

function LeadRow({
  lead,
  href,
  source,
  monitorName,
}: {
  lead: Lead;
  href: string;
  source: string;
  monitorName?: string;
}) {
  const storyTitle = typeof lead.metadata.storyTitle === "string" ? lead.metadata.storyTitle : null;
  return (
    <li>
      <Link
        href={href}
        className="flex gap-4 rounded-xl border bg-card p-4 shadow-xs transition-all duration-150 hover:border-primary/40 hover:shadow-md"
      >
        <ScoreBadge score={lead.intentScore} />
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="line-clamp-1 font-medium">
            {lead.title ?? (storyTitle ? `Comment on “${storyTitle}”` : lead.content)}
          </p>
          {lead.title || storyTitle ? (
            <p className="line-clamp-2 text-sm text-muted-foreground">{lead.content}</p>
          ) : null}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span>{source}</span>
            {monitorName ? <span>Monitor: {monitorName}</span> : null}
            {lead.authorHandle ? <span>@{lead.authorHandle}</span> : null}
            <LocalTime value={lead.publishedAt ?? lead.discoveredAt} mode="relative" />
            {lead.intentCategory ? (
              <span>{INTENT_CATEGORY_LABELS[lead.intentCategory]}</span>
            ) : null}
            <Badge variant="outline">{LEAD_STATUS_LABELS[lead.status]}</Badge>
            {lead.suggestedReply ? (
              <span className="inline-flex items-center gap-1">
                <MessageSquareText className="size-3.5" aria-hidden />
                Reply drafted
              </span>
            ) : null}
          </div>
        </div>
      </Link>
    </li>
  );
}
