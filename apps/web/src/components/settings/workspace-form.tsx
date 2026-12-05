"use client";

import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { Field, FormError } from "@/components/app/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApiAction } from "@/hooks/use-api-action";
import { apiRequest } from "@/lib/api-client";
import { useFieldIds } from "@/hooks/use-field-ids";

export function WorkspaceForm({
  workspace,
}: {
  workspace: { id: string; name: string; slug: string };
}) {
  const fieldId = useFieldIds();
  const router = useRouter();
  const { run, pending, error, fields } = useApiAction();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = {
      name: String(form.get("name") ?? ""),
      slug: String(form.get("slug") ?? "").trim(),
    };
    run(
      () => apiRequest<{ slug: string }>(`/workspaces/${workspace.id}`, { method: "PATCH", body }),
      (updated) => {
        // The URL contains the slug, so follow a rename.
        router.replace(`/w/${updated.slug}/settings`);
        router.refresh();
      },
    );
  }

  return (
    <form onSubmit={onSubmit} className="max-w-md space-y-4">
      <Field label="Name" htmlFor={fieldId("name")} errors={fields.name}>
        <Input
          id={fieldId("name")}
          name="name"
          required
          maxLength={80}
          defaultValue={workspace.name}
        />
      </Field>
      <Field
        label="URL name"
        htmlFor={fieldId("slug")}
        errors={fields.slug}
        hint="Lowercase letters, numbers and dashes."
      >
        <Input
          id={fieldId("slug")}
          name="slug"
          required
          maxLength={48}
          defaultValue={workspace.slug}
        />
      </Field>
      <FormError message={error} />
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}
