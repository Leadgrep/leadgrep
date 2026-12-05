"use client";

import type { Project } from "@leadgrep/types";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { Field, FormError } from "@/components/app/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useApiAction } from "@/hooks/use-api-action";
import { apiRequest } from "@/lib/api-client";
import { textOrNull, toList } from "@/lib/format";
import { useFieldIds } from "@/hooks/use-field-ids";

const LIST_HINT = "One per line (or separated by commas).";

export function ProjectForm({
  workspaceId,
  slug,
  project,
  onboarding = false,
}: {
  workspaceId: string;
  slug: string;
  project?: Project;
  onboarding?: boolean;
}) {
  const fieldId = useFieldIds();
  const router = useRouter();
  const { run, pending, error, fields } = useApiAction();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = {
      name: String(form.get("name") ?? ""),
      website: textOrNull(form.get("website")),
      productDescription: textOrNull(form.get("productDescription")),
      targetAudience: textOrNull(form.get("targetAudience")),
      idealCustomerProfile: textOrNull(form.get("idealCustomerProfile")),
      painPoints: toList(form.get("painPoints")),
      competitors: toList(form.get("competitors")),
      keywords: toList(form.get("keywords")),
      excludedKeywords: toList(form.get("excludedKeywords")),
    };
    if (project) {
      run(() =>
        apiRequest(`/workspaces/${workspaceId}/projects/${project.id}`, { method: "PATCH", body }),
      );
    } else {
      run(
        () => apiRequest<Project>(`/workspaces/${workspaceId}/projects`, { method: "POST", body }),
        (created) =>
          router.push(
            onboarding
              ? `/w/${slug}/monitors/new?projectId=${created.id}&onboarding=1`
              : `/w/${slug}/projects/${created.id}`,
          ),
      );
    }
  }

  return (
    <form onSubmit={onSubmit} className="max-w-2xl space-y-5">
      <Field label="Product name" htmlFor={fieldId("name")} errors={fields.name}>
        <Input
          id={fieldId("name")}
          name="name"
          required
          maxLength={120}
          defaultValue={project?.name}
        />
      </Field>
      <Field label="Website" htmlFor={fieldId("website")} errors={fields.website}>
        <Input
          id={fieldId("website")}
          name="website"
          placeholder="example.com"
          defaultValue={project?.website ?? ""}
        />
      </Field>
      <Field
        label="What does your product do?"
        htmlFor={fieldId("productDescription")}
        errors={fields.productDescription}
        hint="The AI uses this to judge whether a post is a good fit. Be specific."
      >
        <Textarea
          id={fieldId("productDescription")}
          name="productDescription"
          rows={4}
          maxLength={4000}
          defaultValue={project?.productDescription ?? ""}
        />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          label="Target audience"
          htmlFor={fieldId("targetAudience")}
          errors={fields.targetAudience}
        >
          <Textarea
            id={fieldId("targetAudience")}
            name="targetAudience"
            rows={3}
            maxLength={2000}
            defaultValue={project?.targetAudience ?? ""}
          />
        </Field>
        <Field
          label="Ideal customer profile"
          htmlFor={fieldId("idealCustomerProfile")}
          errors={fields.idealCustomerProfile}
        >
          <Textarea
            id={fieldId("idealCustomerProfile")}
            name="idealCustomerProfile"
            rows={3}
            maxLength={2000}
            defaultValue={project?.idealCustomerProfile ?? ""}
          />
        </Field>
        <Field
          label="Pain points you solve"
          htmlFor={fieldId("painPoints")}
          errors={fields.painPoints}
          hint={LIST_HINT}
        >
          <Textarea
            id={fieldId("painPoints")}
            name="painPoints"
            rows={4}
            defaultValue={project?.painPoints.join("\n")}
          />
        </Field>
        <Field
          label="Competitors"
          htmlFor={fieldId("competitors")}
          errors={fields.competitors}
          hint={LIST_HINT}
        >
          <Textarea
            id={fieldId("competitors")}
            name="competitors"
            rows={4}
            defaultValue={project?.competitors.join("\n")}
          />
        </Field>
        <Field
          label="Keywords"
          htmlFor={fieldId("keywords")}
          errors={fields.keywords}
          hint="Suggestions for new monitors. One per line."
        >
          <Textarea
            id={fieldId("keywords")}
            name="keywords"
            rows={4}
            defaultValue={project?.keywords.join("\n")}
          />
        </Field>
        <Field
          label="Always exclude"
          htmlFor={fieldId("excludedKeywords")}
          errors={fields.excludedKeywords}
          hint="Posts containing these are skipped by every monitor in this project."
        >
          <Textarea
            id={fieldId("excludedKeywords")}
            name="excludedKeywords"
            rows={4}
            defaultValue={project?.excludedKeywords.join("\n")}
          />
        </Field>
      </div>
      <FormError message={error} />
      <Button type="submit" disabled={pending}>
        {pending
          ? "Saving…"
          : project
            ? "Save changes"
            : onboarding
              ? "Continue"
              : "Create project"}
      </Button>
    </form>
  );
}
