"use client";

import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { Field, FormError } from "@/components/app/field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useApiAction } from "@/hooks/use-api-action";
import { apiRequest } from "@/lib/api-client";
import { useFieldIds } from "@/hooks/use-field-ids";

export function CreateWorkspaceForm({ firstWorkspace }: { firstWorkspace: boolean }) {
  const fieldId = useFieldIds();
  const router = useRouter();
  const { run, pending, error, fields } = useApiAction();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name") ?? "");
    run(
      () => apiRequest<{ slug: string }>("/workspaces", { method: "POST", body: { name } }),
      (workspace) => router.push(`/w/${workspace.slug}/projects/new?onboarding=1`),
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{firstWorkspace ? "Welcome to LeadGrep" : "New workspace"}</CardTitle>
        <CardDescription>
          {firstWorkspace
            ? "Step 1 of 3: name your workspace. Next you'll describe your product and set up a monitor."
            : "Workspaces keep projects, monitors, leads and provider keys separate."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4">
          <Field
            label="Workspace name"
            htmlFor={fieldId("name")}
            errors={fields.name}
            hint="Usually your company or team name."
          >
            <Input
              id={fieldId("name")}
              name="name"
              required
              maxLength={80}
              placeholder="Acme Inc."
              autoFocus
            />
          </Field>
          <FormError message={error} />
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? "Creating…" : "Continue"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
