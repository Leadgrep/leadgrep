"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FormError } from "@/components/app/field";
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
  const path = `/workspaces/${workspaceId}/monitors/${monitorId}`;

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap gap-2">
        {canRun ? (
          <Button
            disabled={pending}
            onClick={() =>
              run(
                () => apiRequest<{ deduplicated: boolean }>(`${path}/run`, { method: "POST" }),
                (result) => {
                  setNotice(
                    result.deduplicated
                      ? "A run is already queued."
                      : "Run queued. Results appear below.",
                  );
                  router.refresh();
                },
              )
            }
          >
            Run now
          </Button>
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
