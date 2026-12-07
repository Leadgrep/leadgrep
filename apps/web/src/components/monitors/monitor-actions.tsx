"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FormError, selectClassName } from "@/components/app/field";
import { Button } from "@/components/ui/button";
import { useApiAction } from "@/hooks/use-api-action";
import { apiRequest } from "@/lib/api-client";

export function MonitorActions({
  workspaceId,
  slug,
  monitorId,
  isActive,
  canWrite,
  canRun,
}: {
  workspaceId: string;
  slug: string;
  monitorId: string;
  isActive: boolean;
  canWrite: boolean;
  canRun: boolean;
}) {
  const router = useRouter();
  const { run, pending, error } = useApiAction();
  const [notice, setNotice] = useState<string | null>(null);
  const [backfillDays, setBackfillDays] = useState(0);
  const path = `/workspaces/${workspaceId}/monitors/${monitorId}`;

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap gap-2">
        {canRun ? (
          <>
            <select
              aria-label="How far back to search"
              title="A backfill searches this far back once, instead of from the last run. Paid sources charge for the extra pages."
              className={`${selectClassName} w-auto`}
              value={backfillDays}
              disabled={pending}
              onChange={(event) => setBackfillDays(Number(event.target.value))}
            >
              <option value={0}>Since last run</option>
              <option value={7}>Backfill 7 days</option>
              <option value={14}>Backfill 14 days</option>
              <option value={30}>Backfill 30 days</option>
            </select>
            <Button
              disabled={pending}
              onClick={() =>
                run(
                  () =>
                    apiRequest<{ deduplicated: boolean }>(`${path}/run`, {
                      method: "POST",
                      ...(backfillDays ? { body: { backfillDays } } : {}),
                    }),
                  (result) => {
                    setNotice(
                      result.deduplicated
                        ? "A run is already queued."
                        : backfillDays
                          ? `Backfill of ${backfillDays} days queued. Results appear below.`
                          : "Run queued. Results appear below.",
                    );
                    router.refresh();
                  },
                )
              }
            >
              Run now
            </Button>
          </>
        ) : null}
        {canWrite ? (
          <>
            <Button
              variant="outline"
              disabled={pending}
              onClick={() =>
                run(() =>
                  apiRequest(`${path}/${isActive ? "pause" : "resume"}`, { method: "POST" }),
                )
              }
            >
              {isActive ? "Pause" : "Resume"}
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() => {
                if (!window.confirm("Delete this monitor? Leads it found are kept.")) return;
                run(
                  () => apiRequest(path, { method: "DELETE" }),
                  () => router.push(`/w/${slug}/monitors`),
                );
              }}
            >
              Delete
            </Button>
          </>
        ) : null}
      </div>
      {notice ? <p className="text-sm text-muted-foreground">{notice}</p> : null}
      <FormError message={error} />
    </div>
  );
}
