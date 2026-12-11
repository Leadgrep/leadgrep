import type { Lead } from "@leadgrep/types";
import { ExternalLink, Maximize2, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { LocalTime } from "@/components/app/local-time";
import { ScoreBadge } from "@/components/app/score-badge";
import { SourceMark } from "@/components/brand/source-mark";
import { LeadStatusSelect } from "@/components/leads/lead-status-select";
import { ReplyDraft } from "@/components/leads/reply-draft";
import { ScrollIntoViewOnSmallScreens } from "@/components/leads/scroll-into-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { INTENT_CATEGORY_LABELS, LEAD_STATUS_LABELS } from "@/lib/format";

/**
 * The inbox's preview pane: why the lead scored as it did, the post, a reply draft and its status,
 * without leaving the list. "Open" goes to the lead's full page.
 */
export function LeadPreview({
  lead,
  source,
  monitorName,
  workspaceId,
  leadHref,
  closeHref,
  settingsHref,
  canWrite,
  aiConfigured,
}: {
  lead: Lead;
  /** Short source name, e.g. "Reddit". */
  source: string;
  monitorName?: string;
  workspaceId: string;
  leadHref: string;
  closeHref: string;
  settingsHref: string;
  canWrite: boolean;
  aiConfigured: boolean;
}) {
  const storyTitle = typeof lead.metadata.storyTitle === "string" ? lead.metadata.storyTitle : null;
  const title = lead.title ?? (storyTitle ? `Comment on “${storyTitle}”` : null);

  return (
    <section
      aria-label="Lead preview"
      className="overflow-hidden rounded-2xl border bg-card shadow-sm lg:sticky lg:top-6 lg:flex lg:max-h-[calc(100dvh-3rem)] lg:flex-col"
    >
      <ScrollIntoViewOnSmallScreens key={lead.id} />
      <div className="flex items-center justify-between gap-2 border-b px-5 py-3">
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link href={closeHref} scroll={false}>
            <X aria-hidden />
            <span className="lg:hidden">Back to list</span>
            <span className="hidden lg:inline">Close</span>
          </Link>
        </Button>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" asChild>
            {/* External, user-generated destination: no referrer, no opener. */}
            <a href={lead.sourceUrl} target="_blank" rel="noopener noreferrer nofollow">
              Original <ExternalLink />
            </a>
          </Button>
          <Button size="sm" asChild>
            <Link href={leadHref}>
              Open <Maximize2 />
            </Link>
          </Button>
        </div>
      </div>

      <div className="space-y-6 overflow-y-auto p-5">
        <div className="flex items-start gap-4">
          <ScoreBadge
            score={lead.intentScore}
            className="size-14 shrink-0 rounded-xl text-2xl font-bold"
          />
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">Buying intent</p>
            <h2 className="text-lg leading-snug font-semibold">
              {lead.intentCategory ? INTENT_CATEGORY_LABELS[lead.intentCategory] : "Not scored"}
            </h2>
          </div>
        </div>

        {lead.intentReason || lead.painPointSummary || lead.relevanceSummary ? (
          <div className="space-y-2 text-sm leading-relaxed text-muted-foreground">
            {lead.intentReason ? <p>{lead.intentReason}</p> : null}
            {lead.painPointSummary ? (
              <p>
                <span className="font-medium text-foreground">Problem: </span>
                {lead.painPointSummary}
              </p>
            ) : null}
            {lead.relevanceSummary ? (
              <p>
                <span className="font-medium text-foreground">Why it fits: </span>
                {lead.relevanceSummary}
              </p>
            ) : null}
          </div>
        ) : lead.intentScore === null ? (
          <p className="text-sm text-muted-foreground">
            AI scoring was not configured when this lead was found.
          </p>
        ) : null}

        {lead.buyingSignals.length > 0 ? (
          <ul className="flex flex-wrap gap-2" aria-label="Buying signals">
            {lead.buyingSignals.map((signal) => (
              <li key={signal} className="rounded-full border px-3 py-1 text-xs">
                {signal}
              </li>
            ))}
          </ul>
        ) : null}

        <div className="rounded-2xl border p-4">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <Sparkles className="size-4 text-violet-600" aria-hidden /> Suggested reply
          </h3>
          <ReplyDraft
            key={lead.id}
            workspaceId={workspaceId}
            leadId={lead.id}
            reply={lead.suggestedReply}
            canDraft={canWrite}
            aiConfigured={aiConfigured}
            settingsHref={settingsHref}
          />
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <SourceMark provider={lead.provider} className="size-5 rounded text-[8px]" />
            <span className="font-medium text-foreground">{source}</span>
            {lead.authorHandle ? <span>@{lead.authorHandle}</span> : null}
            <span aria-hidden>·</span>
            <LocalTime value={lead.publishedAt ?? lead.discoveredAt} mode="relative" />
          </div>
          {title ? <p className="text-sm font-medium">{title}</p> : null}
          {/* Plain text rendering: post content is untrusted and never interpreted as HTML. */}
          <p className="rounded-xl bg-muted/50 p-4 text-sm leading-relaxed whitespace-pre-wrap break-words">
            {lead.content}
          </p>
          {monitorName ? (
            <p className="text-xs text-muted-foreground">Found by {monitorName}</p>
          ) : null}
        </div>

        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Status</h3>
          {canWrite ? (
            <LeadStatusSelect
              key={lead.id}
              workspaceId={workspaceId}
              leadId={lead.id}
              status={lead.status}
            />
          ) : (
            <Badge variant="outline">{LEAD_STATUS_LABELS[lead.status]}</Badge>
          )}
        </div>
      </div>
    </section>
  );
}
