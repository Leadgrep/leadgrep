"use client";

import { Check, Copy, LoaderCircle, RefreshCw, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { FormError } from "@/components/app/field";
import { Button } from "@/components/ui/button";
import { useApiAction } from "@/hooks/use-api-action";
import { apiRequest } from "@/lib/api-client";

/** A clipboard write that has not settled by then is treated as failed. */
const COPY_TIMEOUT_MS = 3_000;

/**
 * The lead's AI-drafted reply: draft or redraft it, and copy it. LeadGrep never posts it; the user
 * edits and posts it on the platform themselves.
 */
export function ReplyDraft({
  workspaceId,
  leadId,
  reply,
  canDraft,
  aiConfigured,
  settingsHref,
}: {
  workspaceId: string;
  leadId: string;
  reply: string | null;
  /** The user may change leads. */
  canDraft: boolean;
  /** The server has an AI provider key. */
  aiConfigured: boolean;
  /** Where the workspace's AI key is set up. */
  settingsHref: string;
}) {
  const { run, pending, error } = useApiAction();
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const replyRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (copyState !== "copied") return;
    const timer = setTimeout(() => setCopyState("idle"), 2_000);
    return () => clearTimeout(timer);
  }, [copyState]);

  function draft() {
    setCopyState("idle");
    run(() =>
      apiRequest(`/workspaces/${workspaceId}/leads/${leadId}/generate-reply`, { method: "POST" }),
    );
  }

  async function copy() {
    if (!reply) return;
    try {
      // Needs a secure context (HTTPS or localhost) and permission; it can also hang indefinitely.
      await Promise.race([
        navigator.clipboard.writeText(reply),
        new Promise((_, reject) => setTimeout(reject, COPY_TIMEOUT_MS)),
      ]);
      setCopyState("copied");
    } catch {
      // Select the draft so the user can copy it with the keyboard instead.
      const element = replyRef.current;
      const selection = window.getSelection();
      if (element && selection) {
        const range = document.createRange();
        range.selectNodeContents(element);
        selection.removeAllRanges();
        selection.addRange(range);
      }
      setCopyState("failed");
    }
  }

  const canUseAi = canDraft && aiConfigured;

  return (
    <div className="space-y-4" aria-busy={pending}>
      {reply ? (
        <p
          ref={replyRef}
          className="rounded-lg border bg-muted/30 p-4 text-sm leading-relaxed whitespace-pre-wrap break-words select-text"
        >
          {reply}
        </p>
      ) : canUseAi ? (
        <p className="text-sm text-muted-foreground">
          Draft a reply that answers this post and, where it fits, mentions your product with a
          clear disclosure.
        </p>
      ) : !aiConfigured ? (
        <p className="text-sm text-muted-foreground">
          Reply drafting needs an AI key. An owner or admin can add one in{" "}
          <Link href={settingsHref} className="underline underline-offset-4">
            Settings
          </Link>
          .
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">No reply drafted yet.</p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {reply ? (
          <Button onClick={copy} disabled={pending}>
            {copyState === "copied" ? <Check /> : <Copy />}
            {copyState === "copied" ? "Copied" : "Copy reply"}
          </Button>
        ) : null}
        {canUseAi ? (
          <Button variant={reply ? "outline" : "default"} onClick={draft} disabled={pending}>
            {pending ? (
              <LoaderCircle className="animate-spin" />
            ) : reply ? (
              <RefreshCw />
            ) : (
              <Sparkles />
            )}
            {pending ? "Drafting…" : reply ? "Redraft" : "Draft reply"}
          </Button>
        ) : null}
      </div>

      <p className="sr-only" aria-live="polite">
        {pending ? "Drafting a reply" : copyState === "copied" ? "Reply copied" : ""}
      </p>
      {copyState === "failed" ? (
        <FormError message="Could not copy automatically. The reply is selected: press Ctrl+C (⌘C on a Mac) to copy it." />
      ) : null}
      <FormError message={error} />
      {reply || canUseAi ? (
        <p className="text-xs text-muted-foreground">
          AI drafts can be wrong. Review and edit before posting; LeadGrep never posts for you.
        </p>
      ) : null}
    </div>
  );
}
