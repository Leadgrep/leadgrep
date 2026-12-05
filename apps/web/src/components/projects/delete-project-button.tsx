"use client";

import { useRouter } from "next/navigation";
import { FormError } from "@/components/app/field";
import { Button } from "@/components/ui/button";
import { useApiAction } from "@/hooks/use-api-action";
import { apiRequest } from "@/lib/api-client";

export function DeleteProjectButton({
  workspaceId,
  slug,
  projectId,
}: {
  workspaceId: string;
  slug: string;
  projectId: string;
}) {
  const router = useRouter();
  const { run, pending, error } = useApiAction();
  return (
    <div className="space-y-2">
      <Button
        variant="destructive"
        disabled={pending}
        onClick={() => {
          if (
            !window.confirm(
              "Delete this project with all its monitors and leads? This cannot be undone.",
            )
          )
            return;
          run(
            () =>
              apiRequest(`/workspaces/${workspaceId}/projects/${projectId}`, { method: "DELETE" }),
            () => router.push(`/w/${slug}/projects`),
          );
        }}
      >
        Delete project
      </Button>
      <FormError message={error} />
    </div>
  );
}
