"use client";

import { LEAD_STATUSES, type LeadStatus } from "@leadgrep/types";
import { FormError, selectClassName } from "@/components/app/field";
import { useApiAction } from "@/hooks/use-api-action";
import { apiRequest } from "@/lib/api-client";
import { LEAD_STATUS_LABELS } from "@/lib/format";
import { useFieldIds } from "@/hooks/use-field-ids";

export function LeadStatusSelect({
  workspaceId,
  leadId,
  status,
}: {
  workspaceId: string;
  leadId: string;
  status: LeadStatus;
}) {
  const fieldId = useFieldIds();
  const { run, pending, error } = useApiAction();
  return (
    <div className="space-y-2">
      <label className="sr-only" htmlFor={fieldId("lead-status")}>
        Lead status
      </label>
      <select
        id={fieldId("lead-status")}
        className={selectClassName}
        defaultValue={status}
        disabled={pending}
        onChange={(event) =>
          run(() =>
            apiRequest(`/workspaces/${workspaceId}/leads/${leadId}`, {
              method: "PATCH",
              body: { status: event.target.value },
            }),
          )
        }
      >
        {LEAD_STATUSES.map((value) => (
          <option key={value} value={value}>
            {LEAD_STATUS_LABELS[value]}
          </option>
        ))}
      </select>
      <FormError message={error} />
    </div>
  );
}
