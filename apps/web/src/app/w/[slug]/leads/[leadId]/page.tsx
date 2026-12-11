import type { LeadEvent } from "@leadgrep/types";
import { ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { LocalTime } from "@/components/app/local-time";
import { PageHeader } from "@/components/app/page-header";
import { ScoreBadge } from "@/components/app/score-badge";
import { LeadStatusSelect } from "@/components/leads/lead-status-select";
import { ReplyDraft } from "@/components/leads/reply-draft";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { INTENT_CATEGORY_LABELS, LEAD_STATUS_LABELS } from "@/lib/format";
import { leadSource } from "@/server/providers";
import { loadOrNotFound, requireWorkspace } from "@/server/session";

export const metadata: Metadata = { title: "Lead" };

export default async function LeadPage({ params }: PageProps<"/w/[slug]/leads/[leadId]">) {
  const { slug, leadId } = await params;
  const { workspace, services, can } = await requireWorkspace(slug);
  const [lead, history, aiConfigured] = await loadOrNotFound(leadId, () =>
    Promise.all([
      services.leads.getLead(workspace.id, leadId),
      services.leads.getLeadHistory(workspace.id, leadId),
      services.leads.canGenerateReplies(workspace.id),
    ]),
  );
  // The monitor that found the lead; null once it has been deleted.
  const monitor = lead.monitorId
    ? await services.monitors.getMonitor(workspace.id, lead.monitorId).catch(() => null)
    : null;
  const storyTitle = typeof lead.metadata.storyTitle === "string" ? lead.metadata.storyTitle : null;

  return (
    <>
      <PageHeader
        title={lead.title ?? (storyTitle ? `Comment on “${storyTitle}”` : "Post")}
        description={
          <>
            {leadSource(services, lead)}
            {lead.authorHandle ? <> · @{lead.authorHandle}</> : null} ·{" "}
            <LocalTime value={lead.publishedAt ?? lead.discoveredAt} />
            {monitor ? (
              <>
                {" · found by "}
                <Link className="hover:underline" href={`/w/${slug}/monitors/${monitor.id}`}>
                  {monitor.name}
                </Link>
              </>
            ) : null}
          </>
        }
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href={`/w/${slug}/leads`}>Back to inbox</Link>
            </Button>
            <Button asChild>
              {/* External, user-generated destination: no referrer, no opener. */}
              <a href={lead.sourceUrl} target="_blank" rel="noopener noreferrer nofollow">
                Open original <ExternalLink />
              </a>
            </Button>
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Post</CardTitle>
            </CardHeader>
            <CardContent>
              {/* Plain text rendering: post content is untrusted and never interpreted as HTML. */}
              <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                {lead.content}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Suggested reply</CardTitle>
            </CardHeader>
            <CardContent>
              <ReplyDraft
                workspaceId={workspace.id}
                leadId={lead.id}
                reply={lead.suggestedReply}
                canDraft={can("leads:write")}
                aiConfigured={aiConfigured}
                settingsHref={`/w/${slug}/settings`}
              />
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-3">
                <ScoreBadge score={lead.intentScore} /> Buying intent
              </CardTitle>
              <CardDescription>
                {lead.intentCategory
                  ? INTENT_CATEGORY_LABELS[lead.intentCategory]
                  : "Not scored: AI scoring was not configured when this lead was found."}
              </CardDescription>
            </CardHeader>
            {lead.intentReason ||
            lead.painPointSummary ||
            lead.relevanceSummary ||
            lead.buyingSignals.length > 0 ? (
              <CardContent className="space-y-3 text-sm">
                {lead.intentReason ? <p>{lead.intentReason}</p> : null}
                {lead.painPointSummary ? (
                  <p>
                    <span className="font-medium">Problem: </span>
                    {lead.painPointSummary}
                  </p>
                ) : null}
                {lead.relevanceSummary ? (
                  <p>
                    <span className="font-medium">Why it fits: </span>
                    {lead.relevanceSummary}
                  </p>
                ) : null}
                {lead.buyingSignals.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {lead.buyingSignals.map((signal) => (
                      <Badge key={signal} variant="secondary">
                        {signal}
                      </Badge>
                    ))}
                  </div>
                ) : null}
                <p className="text-xs text-muted-foreground">
                  AI assessments can be wrong. Read the post before reaching out.
                </p>
              </CardContent>
            ) : null}
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Status</CardTitle>
            </CardHeader>
            <CardContent>
              {can("leads:write") ? (
                <LeadStatusSelect
                  workspaceId={workspace.id}
                  leadId={lead.id}
                  status={lead.status}
                />
              ) : (
                <Badge variant="outline">{LEAD_STATUS_LABELS[lead.status]}</Badge>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>History</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2 text-sm">
                <li className="flex justify-between gap-2">
                  {lead.monitorRunId ? (
                    <Link
                      className="hover:underline"
                      href={`/w/${slug}/leads?runId=${lead.monitorRunId}`}
                    >
                      Discovered (see this run&apos;s leads)
                    </Link>
                  ) : (
                    <span>Discovered</span>
                  )}
                  <LocalTime value={lead.discoveredAt} mode="relative" />
                </li>
                {history.map((event) => {
                  const label = describeEvent(event);
                  return label ? (
                    <li key={event.id} className="flex justify-between gap-2">
                      <span>{label}</span>
                      <LocalTime value={event.createdAt} mode="relative" />
                    </li>
                  ) : null;
                })}
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}

/** History line for an event, or null for events not shown (e.g. "created", shown as Discovered). */
function describeEvent(event: LeadEvent): string | null {
  if (event.eventType === "reply_generated") return "Reply drafted";
  if (event.eventType !== "status_changed") return null;
  const to = event.metadata.to;
  const label =
    typeof to === "string" && to in LEAD_STATUS_LABELS
      ? LEAD_STATUS_LABELS[to as keyof typeof LEAD_STATUS_LABELS]
      : String(to);
  return `Marked ${label.toLowerCase()}`;
}
